import { createContext, useContext } from 'react';

export const FirebaseContext = createContext(null);

export const useFirebaseContext = () => useContext(FirebaseContext);
