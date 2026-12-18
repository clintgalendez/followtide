export const testDatabaseUrl =
  process.env.TEST_DATABASE_URL ??
  'postgres://followtide:followtide@localhost:5432/followtide_test';
