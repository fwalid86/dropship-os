import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const securityRules = require('@firebase/eslint-plugin-security-rules');

export default [securityRules.flatRecommended];
