import bcrypt from 'bcryptjs';

const SALT_ROUNDS = 10;

// Unmatchable sentinel stored in "user".password_hash until an invited
// staff account accepts its invitation and sets a real password.
// Because this value is not a valid bcrypt hash, bcrypt.compare never matches it.
export const INVITED_PASSWORD_SENTINEL = '!INVITED_NO_PASSWORD!';

export function isAccountInvited(passwordHash) {
  return !passwordHash || passwordHash === INVITED_PASSWORD_SENTINEL;
}

export async function hashPassword(plain) {
  return bcrypt.hash(plain, SALT_ROUNDS);
}

export async function comparePassword(plain, hash) {
  if (isAccountInvited(hash)) return false;
  return bcrypt.compare(plain, hash);
}
