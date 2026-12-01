const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { after, before, beforeEach, test } = require('node:test');
const {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} = require('@firebase/rules-unit-testing');
const { doc, getDoc, serverTimestamp, setDoc, updateDoc } = require('firebase/firestore');

const projectId = 'demo-spartan-g-rules';
let testEnv;

before(async () => {
  const rulesPath = process.env.FIRESTORE_RULES_PATH
    ? path.resolve(process.env.FIRESTORE_RULES_PATH)
    : path.join(__dirname, '..', 'firestore.rules');
  const rules = await fs.readFile(rulesPath, 'utf8');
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

async function seedUsers(users) {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await Promise.all(
      users.map(({ uid, role, isActive = true }) =>
        setDoc(doc(db, 'users', uid), { uid, role, isActive }),
      ),
    );
  });
}

test('normal student signup creates an active profile with matching UID', async () => {
  const studentDb = testEnv.authenticatedContext('student-a').firestore();

  await assertSucceeds(
    setDoc(doc(studentDb, 'users', 'student-a'), {
      uid: 'student-a',
      email: 'student@example.test',
      displayName: 'Student A',
      role: 'student',
      campus: 'Lipa',
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
  );
});

test('student cannot create a profile for another UID', async () => {
  const studentDb = testEnv.authenticatedContext('student-a').firestore();

  await assertFails(
    setDoc(doc(studentDb, 'users', 'student-b'), {
      uid: 'student-b',
      role: 'student',
      isActive: true,
    }),
  );
});

test('student cannot self-create as super_admin', async () => {
  const studentDb = testEnv.authenticatedContext('student-a').firestore();

  await assertFails(
    setDoc(doc(studentDb, 'users', 'student-a'), {
      uid: 'student-a',
      role: 'super_admin',
      isActive: true,
    }),
  );
});

test('student cannot self-create as facilitator', async () => {
  const studentDb = testEnv.authenticatedContext('student-a').firestore();

  await assertFails(
    setDoc(doc(studentDb, 'users', 'student-a'), {
      uid: 'student-a',
      role: 'facilitator',
      isActive: true,
    }),
  );
});

test('signed-out user cannot create a profile', async () => {
  await assertFails(
    setDoc(doc(testEnv.unauthenticatedContext().firestore(), 'users', 'student-c'), {
      uid: 'student-c',
      role: 'student',
      isActive: true,
    }),
  );
});

test('profile UID must match the user document path', async () => {
  const studentDb = testEnv.authenticatedContext('student-a').firestore();

  await assertFails(
    setDoc(doc(studentDb, 'users', 'student-a'), {
      uid: 'student-b',
      role: 'student',
      isActive: true,
    }),
  );
  await assertFails(
    setDoc(doc(studentDb, 'users', 'student-a'), {
      role: 'student',
      isActive: true,
    }),
  );
});

test('students can only update updatedAt under main rules', async () => {
  await seedUsers([{ uid: 'student-a', role: 'student' }]);
  const studentDb = testEnv.authenticatedContext('student-a').firestore();
  const ownUser = doc(studentDb, 'users', 'student-a');

  await assertFails(updateDoc(ownUser, { role: 'facilitator' }));
  await assertFails(updateDoc(ownUser, { role: 'super_admin' }));
  await assertFails(updateDoc(ownUser, { isActive: false }));
  await assertFails(updateDoc(ownUser, { displayName: 'Student A' }));
  await assertSucceeds(updateDoc(ownUser, { updatedAt: serverTimestamp() }));
});

test('student cannot change own role through privileged self-creation', async () => {
  const studentDb = testEnv.authenticatedContext('student-a').firestore();
  const ownUser = doc(studentDb, 'users', 'student-a');
  const createdAsAdmin = await setDoc(ownUser, {
    uid: 'student-a',
    role: 'super_admin',
    isActive: true,
  }).then(
    () => true,
    (error) => {
      assert.equal(error.code, 'permission-denied');
      return false;
    },
  );

  if (!createdAsAdmin) return;
  await assertFails(updateDoc(ownUser, { role: 'facilitator' }));
});

test('super-admin promotion to facilitator remains allowed', async () => {
  await seedUsers([
    { uid: 'admin-a', role: 'super_admin' },
    { uid: 'student-a', role: 'student' },
  ]);
  const adminDb = testEnv.authenticatedContext('admin-a').firestore();

  await assertSucceeds(updateDoc(doc(adminDb, 'users', 'student-a'), { role: 'facilitator' }));

  const facilitatorDb = testEnv.authenticatedContext('student-a').firestore();
  const promotedUser = await assertSucceeds(getDoc(doc(facilitatorDb, 'users', 'student-a')));
  assert.equal(promotedUser.data().role, 'facilitator');
});
