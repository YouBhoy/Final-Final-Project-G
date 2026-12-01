import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  onAuthStateChanged,
  type User,
  updateProfile,
} from "firebase/auth";
import { doc, getDoc, writeBatch, serverTimestamp } from "firebase/firestore";
import { auth, db } from "../firebase/firebase";
import { ALL_CAMPUSES, type Campus, type Role, type AuthSession } from "@spartan-g/shared-types";

/**
 * Firebase Authentication implementation.
 * Uses Firebase Auth for authentication, Firestore for profile data only.
 */

export async function registerUser(
  email: string,
  password: string,
  firstName: string,
  lastName: string,
  role: Role = "student",
  campus?: Campus,
): Promise<AuthSession> {
  if(role!=='student')throw new Error('Staff accounts must be provisioned by an administrator.');
  if(!campus||!ALL_CAMPUSES.includes(campus))throw new Error('Please select your campus.');
  // Create Firebase Auth user
  const { user } = await createUserWithEmailAndPassword(auth, email, password);

  // Set display name in Firebase Auth
  await updateProfile(user, { displayName: `${firstName} ${lastName}` });

  // Create user profile in Firestore
  const userDoc = {
    uid: user.uid,
    email,
    displayName: `${firstName} ${lastName}`,
    role,
    campus,
    isActive: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const batch=writeBatch(db);
  batch.set(doc(db,'users',user.uid),userDoc);
  batch.set(doc(db,'profiles',user.uid),{uid:user.uid,campus,createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
  await batch.commit();

  return {
    uid: user.uid,
    email: user.email,
    emailVerified: user.emailVerified,
    role,
    displayName: userDoc.displayName,
    campus,
  };
}

export async function loginUser(
  email: string,
  password: string
): Promise<AuthSession> {
  // Authenticate with Firebase Auth
  const { user } = await signInWithEmailAndPassword(auth, email, password);

  // Get user profile from Firestore
  const userDoc = await getDoc(doc(db, "users", user.uid));

  if (!userDoc.exists()) {
    throw new Error("User profile not found");
  }

  const userData = userDoc.data();

  if (auth.currentUser!==user || !userData.isActive || !['student','facilitator','super_admin'].includes(userData.role)) {
    throw new Error("Account is deactivated");
  }

  return {
    uid: user.uid,
    email: user.email,
    emailVerified: user.emailVerified,
    role: userData.role,
    displayName: user.displayName ?? userData.displayName,
  };
}

export async function logoutUser(): Promise<void> {
  await signOut(auth);
}

export async function resetPassword(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email);
}

export function onAuthChange(
  callback: (user: AuthSession | null) => void,
  pending:()=>void=()=>{},
): () => void {
  let generation=0,active=true;
  const unsubscribe=onAuthStateChanged(auth, async (firebaseUser) => {
    const request=++generation;pending();
    const current=()=>active&&request===generation&&auth.currentUser===firebaseUser;
    try{
    if (firebaseUser && !firebaseUser.isAnonymous) {
      // Get user profile from Firestore
      const userDoc = await getDoc(doc(db, "users", firebaseUser.uid));
      if(!current())return;

      if (!userDoc.exists()) {
        callback(null);
        return;
      }

      const userData = userDoc.data();

      if (!userData.isActive || !['student','facilitator','super_admin'].includes(userData.role)) {
        callback(null);
        return;
      }

      callback({
        uid: firebaseUser.uid,
        email: firebaseUser.email,
        emailVerified: firebaseUser.emailVerified,
        role: userData.role,
        displayName: firebaseUser.displayName ?? userData.displayName,
      });
    } else {
      if(current())callback(null);
    }
    }catch{if(current())callback(null);}
  });
  return()=>{active=false;generation++;unsubscribe();};
}

export function getRoleRedirect(role: Role): string {
  const routes: Record<Role, string> = {
    student: "/student/dashboard",
    facilitator: "/facilitator/dashboard",
    super_admin: "/admin/dashboard",
  };
  return routes[role];
}
