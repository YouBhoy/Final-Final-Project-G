const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { after, before, beforeEach, test } = require('node:test');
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

test('assessment start, resume, response lookup, and draft-save shapes', async () => {
  await seed([
    ['users', 'student-a', { uid: 'student-a', role: 'student', isActive: true }],
    ['assessments', 'assessment-a', { isPublished: true, maxAttempts: 3 }],
    ['assessments', 'new-assessment', { isPublished: true, maxAttempts: 3 }],
    ['assessments', 'allowed-assessment', { isPublished: true, maxAttempts: 3 }],
    ['assessment_attempts', 'assessment-a_student-a_1', {
      assessmentId: 'assessment-a',
      studentId: 'student-a',
      answers: [],
      status: 'in_progress',
      startedAt: Timestamp.now(),
      attemptNumber: 1,
      draftRevision: 0,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    }],
    ['assessment_responses', 'response-a', {
      assessmentId: 'assessment-a',
      studentId: 'student-a',
      questionId: 'question-a',
      value: '1',
    }],
  ]);
  const studentDb = testEnv.authenticatedContext('student-a').firestore();

  await assertSucceeds(getDoc(doc(studentDb, 'assessments', 'assessment-a')));
  await assertSucceeds(getDocs(query(
    collection(studentDb, 'assessment_attempts'),
    where('assessmentId', '==', 'assessment-a'),
    where('studentId', '==', 'student-a'),
    where('status', '==', 'in_progress'),
  )));
  await assertFails(getDoc(doc(studentDb, 'assessment_overrides', 'assessment-a_student-a')));
  await assertFails(getDoc(doc(studentDb, 'assessment_attempts', 'new-assessment_student-a_1')));
  await assertFails(setDoc(doc(studentDb, 'assessment_attempts', 'new-assessment_student-a_1'), {
    assessmentId: 'new-assessment',
    studentId: 'student-a',
    answers: [],
    status: 'in_progress',
    startedAt: serverTimestamp(),
    attemptNumber: 1,
    draftRevision: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }));
  await assertSucceeds(setDoc(doc(studentDb, 'assessment_attempts', 'allowed-assessment_student-a_1'), {
    assessmentId: 'allowed-assessment',
    studentId: 'student-a',
    answers: [],
    status: 'in_progress',
    startedAt: serverTimestamp(),
    attemptNumber: 1,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }));
  await assertFails(getDocs(query(
    collection(studentDb, 'assessment_responses'),
    where('assessmentId', '==', 'assessment-a'),
    where('questionId', '==', 'question-a'),
  )));
  await assertFails(updateDoc(doc(studentDb, 'assessment_attempts', 'assessment-a_student-a_1'), {
    answers: [{ questionId: 'question-a', value: '1', answeredAt: new Date() }],
    draftRevision: 1,
    updatedAt: serverTimestamp(),
  }));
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
