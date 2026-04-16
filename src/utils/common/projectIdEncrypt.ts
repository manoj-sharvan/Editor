/**
 * Encryption utilities for project IDs
 * Simple XOR-based encryption for basic obfuscation with fixed 10-character length
 */

// Get encryption key from environment or use default
const ENCRYPTION_KEY = import.meta.env.VITE_APP_ENCRYPTION_KEY || 'zrealty3d-project-key-2024';


/**
 * Simple XOR encryption/decryption
 */
function xorEncryptDecrypt(input: string, key: string): string {
  let result = '';
  for (let i = 0; i < input.length; i++) {
    result += String.fromCharCode(input.charCodeAt(i) ^ key.charCodeAt(i % key.length));
  }
  return result;
}



/**
 * Decrypt a project ID from a 10-character encrypted string
 * @param encryptedId - The 10-character encrypted ID
 * @returns Decrypted project ID as number, or null if decryption fails
 */
export function decryptProjectId(encryptedId: string): number | null {
  if (!encryptedId) return null;

  try {
    // Add back Base64 padding if it was stripped
    // For a 10-character string, we need 2 '=' to make it 12 (multiple of 4)
    let base64 = encryptedId;
    while (base64.length % 4 !== 0) {
      base64 += '=';
    }

    const decoded = atob(base64);
    const decrypted = xorEncryptDecrypt(decoded, ENCRYPTION_KEY);

    // Remove the '0' padding we added during encryption
    const stripped = decrypted.replace(/^0+/, '') || '0';
    const result = parseInt(stripped, 10);

    return isNaN(result) ? null : result;
  } catch (error) {
    console.error('Failed to decrypt project ID:', error);
    return null;
  }
}
