/**
 * PIN hardening tests: khud ke SHA-256 ko Node ke asal crypto se
 * cross-check, hash format, legacy plain verify + migration flag,
 * default PIN pehchan.
 */
import { describe, it, expect } from 'vitest';
import { createHash, randomBytes } from 'node:crypto';
import { sha256Hex, hashPin, isHashedPin, verifyPin, isDefaultPin } from '../src/lib/pin';

const nodeSha = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');

describe('sha256Hex (khud ka sync implementation)', () => {
  it('known vectors sahi hain', () => {
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(sha256Hex('1234')).toBe('03ac674216f3e15c761ee1a5e255f067953623c8b388b4459e13f978d7c846f4');
    // multi-block (56 byte) classic vector
    expect(sha256Hex('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'))
      .toBe('248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1');
  });
  it('random + Hindi + lambe strings par Node crypto se hu-ba-hu milta hai', () => {
    const samples = [
      randomBytes(100).toString('hex'),
      'दुकान का PIN नंबर',
      'x'.repeat(5000),
      'salt:9876',
      'मिश्रित mixed 123 !@#',
    ];
    for (const s of samples) expect(sha256Hex(s)).toBe(nodeSha(s));
  });
});

describe('PIN store/verify', () => {
  it('hashPin format s256$salt$hex hai aur plain kabhi nahi dikhta', () => {
    const h = hashPin('4321', 'st_abc');
    expect(h.startsWith('s256$st_abc$')).toBe(true);
    expect(h).not.toContain('4321');
    expect(isHashedPin(h)).toBe(true);
    expect(isHashedPin('4321')).toBe(false);
    expect(isHashedPin('')).toBe(false);
    expect(isHashedPin(undefined)).toBe(false);
  });
  it('salt alag ho to ek hi PIN ka hash alag hota hai', () => {
    expect(hashPin('1234', 'a')).not.toBe(hashPin('1234', 'b'));
  });
  it('verifyPin: hashed sahi/galat', () => {
    const h = hashPin('9876', 'applock');
    expect(verifyPin('9876', h)).toEqual({ ok: true, legacy: false });
    expect(verifyPin('9877', h).ok).toBe(false);
    expect(verifyPin('', h).ok).toBe(false);
    expect(verifyPin('9876', '').ok).toBe(false);
    expect(verifyPin('9876', undefined).ok).toBe(false);
  });
  it('verifyPin: purana plain PIN chalta hai aur legacy flag deta hai (migration ke liye)', () => {
    expect(verifyPin('1234', '1234')).toEqual({ ok: true, legacy: true });
    expect(verifyPin('0000', '1234')).toEqual({ ok: false, legacy: true });
  });
  it('isDefaultPin: plain aur hashed dono roop me defaults pakadta hai', () => {
    expect(isDefaultPin('1234')).toBe(true);
    expect(isDefaultPin('2222')).toBe(true);
    expect(isDefaultPin('1111')).toBe(true);
    expect(isDefaultPin(hashPin('1234', 'st_x'))).toBe(true);
    expect(isDefaultPin(hashPin('5678', 'st_x'))).toBe(false);
    expect(isDefaultPin('')).toBe(false);
    expect(isDefaultPin(undefined)).toBe(false);
  });
});
