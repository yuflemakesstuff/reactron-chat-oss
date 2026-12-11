import { initializeApp } from "firebase/app";
import { getAuth, signInAnonymously, onAuthStateChanged } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyAraQ6Mh2o4OVQ4-IMA-94Iqyedc61fWII",
  authDomain: "reactron-chat-rt-system.firebaseapp.com",
  projectId: "reactron-chat-rt-system",
  storageBucket: "reactron-chat-rt-system.firebasestorage.app",
  messagingSenderId: "101212720474",
  appId: "1:101212720474:web:a1dc1fed1e916ebde4f763"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const signInAnon = () => signInAnonymously(auth);
export const watchAuth = (cb) => onAuthStateChanged(auth, cb);
