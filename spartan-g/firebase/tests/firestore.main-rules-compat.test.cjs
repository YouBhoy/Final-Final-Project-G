const assert = require('node:assert/strict');
const fsSync = require('node:fs');
const fs = require('node:fs/promises');
const Module = require('node:module');
const path = require('node:path');
const { after, before, beforeEach, test } = require('node:test');
const ts = require('typescript');
const {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} = require('@firebase/rules-unit-testing');
const {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} = require('firebase/firestore');

const projectId = 'demo-spartan-g-main-compat';
let testEnv;
const repositoryRoot = path.resolve(__dirname, '../..');

function loadAssessmentDraftModule() {
  const filename = path.join(repositoryRoot, 'packages/shared-services/src/services/assessment-draft.ts');
  const source = fsSync.readFileSync(filename, 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = Module._nodeModulePaths(path.dirname(filename));
  loaded._compile(compiled, filename);
  return loaded.exports;
}

const { DraftConflict, saveDraftSnapshot } = loadAssessmentDraftModule();
let repositoryDb;
let repositoryUid;

function loadAssessmentResponseRepository() {
  const filename = path.join(repositoryRoot, 'packages/shared-services/src/repositories/assessment-response.repository.ts');
  const source = fsSync.readFileSync(filename, 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  }).outputText;
  const originalLoad = Module._load;
  const firestoreSdk = require('firebase/firestore');
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = Module._nodeModulePaths(path.dirname(filename));
  Module._load = function (request, parent, isMain) {
    if (parent && parent.filename === filename) {
      if (request === '@spartan-g/shared-types') {
        return { COLLECTIONS: { ASSESSMENT_RESPONSES: 'assessment_responses' } };
      }
      if (request === '../firebase/firestore') {
        return { ...firestoreSdk, getFirestoreDb: () => repositoryDb };
      }
      if (request === '../firebase/auth') {
        return { getFirebaseAuth: () => ({ currentUser: repositoryUid ? { uid: repositoryUid } : null }) };
      }
      if (request === './base.repository') {
        return {
          BaseRepository: class {
            constructor(collectionName) {
              this.collectionName = collectionName;
            }
            async getAll(constraints = []) {
              const collectionRef = firestoreSdk.collection(repositoryDb, this.collectionName);
              const target = constraints.length
                ? firestoreSdk.query(collectionRef, ...constraints)
                : firestoreSdk.query(collectionRef);
              const snapshot = await firestoreSdk.getDocs(target);
              return snapshot.docs.map((document) => ({ ...document.data(), id: document.id }));
            }
          },
        };
      }
    }
    return originalLoad.call(this, request, parent, isMain);
  };
  try {
    loaded._compile(compiled, filename);
  } finally {
    Module._load = originalLoad;
  }
  return loaded.exports.assessmentResponseRepository;
}

const assessmentResponseRepository = loadAssessmentResponseRepository();

before(async () => {
  const rulesPath = process.env.FIRESTORE_RULES_PATH;
  if (!rulesPath) {
    throw new Error('Set FIRESTORE_RULES_PATH to a copy of origin/main firestore.rules.');
  }
  const rules = await fs.readFile(path.resolve(rulesPath), 'utf8');
  testEnv = await initializeTestEnvironment({
    projectId,
    firestore: { rules },
  });
});

after(async () => {
  await testEnv?.cleanup();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

async function seed(data) {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    for (const [collectionName, id, value] of data) {
      await setDoc(doc(db, collectionName, id), value);
    }
  });
}

function futureSlot() {
  const slotMs = Math.ceil((Date.now() + 60 * 60 * 1000) / 1_800_000) * 1_800_000;
  return Timestamp.fromMillis(slotMs);
}

test('mobile signup writes the accepted student and initial profile shapes', async () => {
  const studentDb = testEnv.authenticatedContext('student-a').firestore();
  await assertSucceeds(setDoc(doc(studentDb, 'users', 'student-a'), {
    uid: 'student-a',
    email: 'student@example.test',
    displayName: 'Student A',
    role: 'student',
    campus: 'Lipa',
    isActive: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }));
  await assertSucceeds(setDoc(doc(studentDb, 'profiles', 'student-a'), {
    uid: 'student-a',
    campus: 'Lipa',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }));

  await assertFails(setDoc(doc(studentDb, 'users', 'self-admin'), {
    uid: 'self-admin',
    email: 'admin@example.test',
    displayName: 'Self Admin',
    role: 'super_admin',
    campus: 'Lipa',
    isActive: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }));
  await assertFails(updateDoc(doc(studentDb, 'users', 'student-a'), {
    role: 'facilitator',
    updatedAt: serverTimestamp(),
  }));
});

test('assessment start, draft save, resume, and missing override query succeed', async () => {
  await seed([
    ['users', 'student-a', { uid: 'student-a', role: 'student', isActive: true }],
    ['assessments', 'assessment-a', { isPublished: true, maxAttempts: 3 }],
  ]);
  const studentDb = testEnv.authenticatedContext('student-a').firestore();

  await assertSucceeds(getDoc(doc(studentDb, 'assessments', 'assessment-a')));
  const overrideQuery = await assertSucceeds(getDocs(query(
    collection(studentDb, 'assessment_overrides'),
    where('assessmentId', '==', 'assessment-a'),
    where('studentId', '==', 'student-a'),
  )));
  assert.equal(overrideQuery.empty, true);

  const attemptRef = doc(studentDb, 'assessment_attempts', 'assessment-a_student-a_1');
  const createAttempt = (marker) => runTransaction(studentDb, async (transaction) => {
    transaction.set(attemptRef, {
      id: marker,
      assessmentId: 'assessment-a',
      studentId: 'student-a',
      answers: [],
      status: 'in_progress',
      startedAt: serverTimestamp(),
      attemptNumber: 1,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });
  await assertSucceeds(createAttempt(doc(collection(studentDb, 'assessment_attempts')).id));
  await assertSucceeds(getDocs(query(
    collection(studentDb, 'assessment_attempts'),
    where('assessmentId', '==', 'assessment-a'),
    where('studentId', '==', 'student-a'),
    where('status', '==', 'in_progress'),
  )));
  await assertSucceeds(updateDoc(attemptRef, {
    answers: [
      { questionId: 'q1', value: '2', answeredAt: Timestamp.now() },
      { questionId: 'q2', value: '0', answeredAt: Timestamp.now() },
    ],
    updatedAt: serverTimestamp(),
  }));
  const resumed = await assertSucceeds(getDoc(doc(studentDb, 'assessment_attempts', 'assessment-a_student-a_1')));
  assert.deepEqual(
    Object.fromEntries(resumed.data().answers.map((answer) => [answer.questionId, answer.value])),
    { q1: '2', q2: '0' },
  );
  assert.equal(Object.hasOwn(resumed.data(), 'draftRevision'), false);
  await assertFails(createAttempt(doc(collection(studentDb, 'assessment_attempts')).id));
  const afterDuplicate = await assertSucceeds(getDoc(attemptRef));
  assert.deepEqual(
    Object.fromEntries(afterDuplicate.data().answers.map((answer) => [answer.questionId, answer.value])),
    { q1: '2', q2: '0' },
  );
  const resumedAfterRace = await assertSucceeds(getDocs(query(
    collection(studentDb, 'assessment_attempts'),
    where('assessmentId', '==', 'assessment-a'),
    where('studentId', '==', 'student-a'),
    where('status', '==', 'in_progress'),
  )));
  assert.equal(resumedAfterRace.size, 1);
  assert.equal(resumedAfterRace.docs[0].id, attemptRef.id);
});

test('an in-session answer snapshot advances the baseline before the submit snapshot', async () => {
  await seed([
    ['users', 'student-a', { uid: 'student-a', role: 'student', isActive: true }],
    ['assessment_attempts', 'assessment-a_student-a_1', {
      assessmentId: 'assessment-a',
      studentId: 'student-a',
      answers: [
        { questionId: 'q1', value: '0', answeredAt: Timestamp.now() },
        { questionId: 'q2', value: '0', answeredAt: Timestamp.now() },
      ],
      status: 'in_progress',
      startedAt: Timestamp.now(),
      attemptNumber: 1,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    }],
  ]);
  const studentDb = testEnv.authenticatedContext('student-a').firestore();
  const attemptId = 'assessment-a_student-a_1';
  const loaded = await assertSucceeds(getDoc(doc(studentDb, 'assessment_attempts', attemptId)));
  let baseline = loaded.data().answers.map(({ questionId, value }) => ({ questionId, value }));

  baseline = await saveDraftSnapshot(
    studentDb,
    attemptId,
    'student-a',
    [{ questionId: 'q1', value: '1' }, { questionId: 'q2', value: '0' }],
    baseline,
    () => true,
  );
  baseline = await saveDraftSnapshot(
    studentDb,
    attemptId,
    'student-a',
    [{ questionId: 'q1', value: '1' }, { questionId: 'q2', value: '2' }],
    baseline,
    () => true,
  );

  const submitted = await assertSucceeds(getDoc(doc(studentDb, 'assessment_attempts', attemptId)));
  assert.deepEqual(
    Object.fromEntries(submitted.data().answers.map(({ questionId, value }) => [questionId, value])),
    { q1: '1', q2: '2' },
  );
  assert.deepEqual(
    baseline.map(({ questionId, value }) => ({ questionId, value })),
    [{ questionId: 'q1', value: '1' }, { questionId: 'q2', value: '2' }],
  );
});

test('stale assessment snapshot from a second client is rejected', async () => {
  await seed([
    ['users', 'student-a', { uid: 'student-a', role: 'student', isActive: true }],
    ['assessment_attempts', 'assessment-a_student-a_1', {
      assessmentId: 'assessment-a',
      studentId: 'student-a',
      answers: [{ questionId: 'q1', value: '0', answeredAt: Timestamp.now() }],
      status: 'in_progress',
      startedAt: Timestamp.now(),
      attemptNumber: 1,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    }],
  ]);
  const firstClient = testEnv.authenticatedContext('student-a').firestore();
  const secondClient = testEnv.authenticatedContext('student-a').firestore();
  const baseline = [{ questionId: 'q1', value: '0' }];

  const savedByFirst = await saveDraftSnapshot(
    firstClient,
    'assessment-a_student-a_1',
    'student-a',
    [{ questionId: 'q1', value: '1' }],
    baseline,
    () => true,
  );
  assert.deepEqual(savedByFirst.map(({ questionId, value }) => ({ questionId, value })), [
    { questionId: 'q1', value: '1' },
  ]);

  await assert.rejects(
    saveDraftSnapshot(
      secondClient,
      'assessment-a_student-a_1',
      'student-a',
      [{ questionId: 'q1', value: '2' }],
      baseline,
      () => true,
    ),
    (error) => error instanceof DraftConflict && error.code === 'draft-conflict',
  );
});

test('student and assigned facilitator response queries are scoped to one student', async () => {
  await seed([
    ['users', 'student-a', { uid: 'student-a', role: 'student', isActive: true }],
    ['users', 'student-b', { uid: 'student-b', role: 'student', isActive: true }],
    ['users', 'facilitator-a', { uid: 'facilitator-a', role: 'facilitator', isActive: true }],
    ['users', 'facilitator-b', { uid: 'facilitator-b', role: 'facilitator', isActive: true }],
    ['facilitator_student_links', 'facilitator-a_student-a', {
      facilitatorId: 'facilitator-a',
      studentId: 'student-a',
      status: 'accepted',
      requestedAt: Timestamp.now(),
    }],
    ['assessment_responses', 'response-a', {
      assessmentId: 'assessment-a',
      studentId: 'student-a',
      questionId: 'q1',
      value: '1',
    }],
    ['assessment_responses', 'response-b', {
      assessmentId: 'assessment-a',
      studentId: 'student-b',
      questionId: 'q1',
      value: '2',
    }],
  ]);

  const studentDb = testEnv.authenticatedContext('student-a').firestore();
  const assignedFacilitatorDb = testEnv.authenticatedContext('facilitator-a').firestore();
  const unassignedFacilitatorDb = testEnv.authenticatedContext('facilitator-b').firestore();

  repositoryDb = studentDb;
  repositoryUid = 'student-a';
  const ownResponses = await assertSucceeds(assessmentResponseRepository.getByAssessment('assessment-a'));
  assert.equal(ownResponses.length, 1);
  await assertFails(assessmentResponseRepository.getByAssessmentForFacilitator('assessment-a', 'student-b'));

  repositoryDb = assignedFacilitatorDb;
  repositoryUid = 'facilitator-a';
  const assignedResponses = await assertSucceeds(
    assessmentResponseRepository.getByAssessmentForFacilitator('assessment-a', 'student-a'),
  );
  assert.equal(assignedResponses.length, 1);

  repositoryDb = unassignedFacilitatorDb;
  repositoryUid = 'facilitator-b';
  await assertFails(assessmentResponseRepository.getByAssessmentForFacilitator('assessment-a', 'student-a'));
});

test('mobile appointment request overlap check and legacy booking write', async () => {
  await seed([
    ['users', 'student-a', { uid: 'student-a', role: 'student', isActive: true, campus: 'Lipa' }],
    ['users', 'student-b', { uid: 'student-b', role: 'student', isActive: true, campus: 'Lipa' }],
    ['users', 'facilitator-a', { uid: 'facilitator-a', role: 'facilitator', isActive: true }],
    ['appointment_booking_config', 'spark', { version: 1, availabilityVersion: 1 }],
    ['appointments', 'existing-appointment', {
      studentId: 'student-b',
      facilitatorId: 'facilitator-a',
      scheduledAt: futureSlot(),
      durationMinutes: 60,
      status: 'requested',
      notifyBeforeMinutes: 30,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    }],
  ]);
  const studentDb = testEnv.authenticatedContext('student-a').firestore();

  await assertFails(getDocs(query(
    collection(studentDb, 'appointments'),
    where('facilitatorId', '==', 'facilitator-a'),
    where('status', 'in', ['requested', 'accepted']),
  )));
  await assertFails(setDoc(doc(studentDb, 'appointments', 'mobile-request'), {
    studentId: 'student-a',
    facilitatorId: 'facilitator-a',
    scheduledAt: futureSlot(),
    durationMinutes: 60,
    status: 'requested',
    notifyBeforeMinutes: 30,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }));
});

test('facilitator acceptance transaction uses a link shape main rules reject', async () => {
  await seed([
    ['users', 'student-a', { uid: 'student-a', role: 'student', isActive: true }],
    ['users', 'facilitator-a', { uid: 'facilitator-a', role: 'facilitator', isActive: true }],
    ['appointment_booking_config', 'spark', { version: 1, availabilityVersion: 0 }],
    ['appointments', 'appointment-a', {
      studentId: 'student-a',
      facilitatorId: 'facilitator-a',
      scheduledAt: futureSlot(),
      durationMinutes: 60,
      status: 'requested',
      notifyBeforeMinutes: 30,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    }],
  ]);
  const facilitatorDb = testEnv.authenticatedContext('facilitator-a').firestore();
  const appointmentRef = doc(facilitatorDb, 'appointments', 'appointment-a');
  const linkRef = doc(facilitatorDb, 'facilitator_student_links', 'facilitator-a_student-a');

  await assertFails(runTransaction(facilitatorDb, async (transaction) => {
    const appointment = await transaction.get(appointmentRef);
    const link = await transaction.get(linkRef);
    assert.equal(appointment.data().status, 'requested');
    assert.equal(link.exists(), false);
    transaction.update(appointmentRef, {
      status: 'accepted',
      acceptedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    transaction.set(linkRef, {
      facilitatorId: 'facilitator-a',
      studentId: 'student-a',
      status: 'accepted',
      requestedAt: serverTimestamp(),
      respondedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }));
});

test('mobile writes to overrides and mobile-only persistence follow main-rule denials', async () => {
  await seed([
    ['users', 'student-a', { uid: 'student-a', role: 'student', isActive: true }],
    ['users', 'facilitator-a', { uid: 'facilitator-a', role: 'facilitator', isActive: true }],
    ['student_gardens', 'student-a', {
      studentId: 'student-a',
      level: 1,
      xp: 0,
      seeds: 0,
      streakCount: 0,
      lastCheckInDate: '',
      lastWateredDate: '',
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    }],
  ]);
  const studentDb = testEnv.authenticatedContext('student-a').firestore();
  const facilitatorDb = testEnv.authenticatedContext('facilitator-a').firestore();

  await testEnv.withSecurityRulesDisabled(async (context) => {
    const adminDb = context.firestore();
    const saved = await getDoc(doc(adminDb, 'student_gardens', 'student-a'));
    assert.equal(saved.exists(), true);
    assert.equal(saved.data().studentId, 'student-a');
  });
  await assertSucceeds(getDoc(doc(studentDb, 'users', 'student-a')));
  await assertSucceeds(getDoc(doc(studentDb, 'student_gardens', 'student-a')));
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await deleteDoc(doc(context.firestore(), 'student_gardens', 'student-a'));
  });
  await assertSucceeds(getDoc(doc(studentDb, 'student_gardens', 'student-a')));
  await assertFails(setDoc(doc(studentDb, 'student_gardens', 'student-a'), {
    studentId: 'student-a',
    level: 1,
    xp: 0,
    seeds: 0,
    streakCount: 0,
    lastCheckInDate: '',
    lastWateredDate: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }));
  await assertFails(getDoc(doc(studentDb, 'forest_notes', 'attempt-a')));
  await assertFails(setDoc(doc(studentDb, 'forest_notes', 'attempt-a'), {
    studentId: 'student-a',
    attemptId: 'attempt-a',
    note: 'Personal reflection',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }));
  await assertFails(getDoc(doc(studentDb, 'assistant_usage', 'student-a')));
  await assertFails(setDoc(doc(studentDb, 'assistant_usage', 'student-a'), {
    studentId: 'student-a',
    date: new Date().toISOString().slice(0, 10),
    count: 1,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }));
  await assertFails(setDoc(doc(facilitatorDb, 'assessment_overrides', 'assessment-a_student-a'), {
    assessmentId: 'assessment-a',
    studentId: 'student-a',
    maxAttemptsOverride: 2,
    grantedBy: 'facilitator-a',
    grantedAt: serverTimestamp(),
    reason: 'Approved',
  }));
  await assertFails(setDoc(doc(facilitatorDb, 'assessment_ai_summaries', 'attempt-a'), {
    studentId: 'student-a',
    summary: 'Summary text',
    createdAt: serverTimestamp(),
  }));
});
