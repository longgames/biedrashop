// Adres bazy Firebase Realtime Database dla wspólnych list (lists/<id>).
// Nie jest tajny – dostęp chronią reguły bazy (firebase/database.rules.json) i długi, losowy
// identyfikator listy w linku. Pusty = aplikacja działa tylko na tym urządzeniu.
// Do testów lokalnych: VITE_LIST_DB=http://localhost:9500 npm run build (scripts/fake-firebase.mjs).
export const LIST_DB: string = import.meta.env.VITE_LIST_DB || 'https://zakupownik-1807a-default-rtdb.europe-west1.firebasedatabase.app';
