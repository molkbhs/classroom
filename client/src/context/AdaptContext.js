import { createContext, useContext } from 'react';
export const AdaptContext = createContext(new Set());
export const useApplied = () => useContext(AdaptContext); // règles actuellement appliquées
