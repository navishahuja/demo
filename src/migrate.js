import { openDatabase, runMigrations } from './db.js';

const db = openDatabase();
runMigrations(db);
console.log('Database migrations applied.');
