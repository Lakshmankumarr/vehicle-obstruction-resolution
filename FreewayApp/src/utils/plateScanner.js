/**
 * FreeWay Community — Plate Scanner Utility
 * On-device OCR of Indian vehicle number plates using ML Kit Text Recognition.
 * 100% free-tier: on-device inference, no server round-trip, no API keys.
 *
 * Indian plate formats handled:
 *   - Standard  : AP09TA2948, TS07AB1234, MH12AB1234  (2L-2D-1/2L-4D)
 *   - BH-series : 22BH1234AA (2D-BH-4D-2L)
 *   - OCR confusion correction: O↔0, I↔1, S↔5, B↔8, Z↔2, G↔6, D↔0
 *     applied position-aware (letter slots expect letters, digit slots expect digits)
 */
import { Platform, PermissionsAndroid, Alert } from 'react-native';
import * as ImagePicker from 'expo-image-picker';

let mlKitModule = null;
let mlKitLoadAttempted = false;

async function loadMlKit() {
  if (mlKitLoadAttempted) return mlKitModule;
  mlKitLoadAttempted = true;
  try {
    // Lazy require so Expo Go (no native module) degrades gracefully
    mlKitModule = require('@react-native-ml-kit/text-recognition').default;
  } catch (e) {
    console.warn('ML Kit text-recognition native module unavailable (Expo Go?).', e?.message);
    mlKitModule = null;
  }
  return mlKitModule;
}

// ---------- Image picking (Camera / Gallery) ----------

async function ensureAndroidMediaPermission(androidPermission) {
  if (Platform.OS !== 'android') return true;
  try {
    const granted = await PermissionsAndroid.request(androidPermission, {
      title: 'Camera & Photo Permission',
      message: 'FreeWay needs access to scan a vehicle number plate photo.',
      buttonPositive: 'OK',
      buttonNegative: 'Cancel',
    });
    return granted === PermissionsAndroid.RESULTS.GRANTED;
  } catch (e) {
    console.warn('Permission request failed:', e);
    return false;
  }
}

/**
 * Opens a picker sheet choice ('camera' | 'gallery') and returns a local image URI.
 * Returns null if cancelled or permission denied (no crash).
 */
export async function pickPlateImage(source) {
  try {
    const options = {
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.7,
      allowsEditing: false,
      exif: false,
    };

    if (source === 'camera') {
      // expo-image-picker handles CAMERA permission internally via native prompt
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm?.granted) {
        Alert.alert('Permission Needed', 'Camera access is required to scan a plate.');
        return null;
      }
      const result = await ImagePicker.launchCameraAsync(options);
      if (result?.canceled || !result?.assets?.[0]?.uri) return null;
      return result.assets[0].uri;
    }

    // Gallery — handle Android 13+ READ_MEDIA_IMAGES vs legacy READ_EXTERNAL_STORAGE
    if (Platform.OS === 'android' && Platform.Version >= 33) {
      const ok = await ensureAndroidMediaPermission(PermissionsAndroid.PERMISSIONS.READ_MEDIA_IMAGES);
      if (!ok) {
        Alert.alert('Permission Needed', 'Photo access is required to pick a plate image.');
        return null;
      }
    }
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm?.granted) {
      Alert.alert('Permission Needed', 'Photo library access is required to pick a plate image.');
      return null;
    }
    const result = await ImagePicker.launchImageLibraryAsync(options);
    if (result?.canceled || !result?.assets?.[0]?.uri) return null;
    return result.assets[0].uri;
  } catch (e) {
    console.warn('pickPlateImage error:', e);
    return null;
  }
}

// ---------- Indian plate parsing ----------

const OCR_CONFUSIONS = {
  DIGIT_TO_LETTER: { '0': 'O', '1': 'I', '2': 'Z', '5': 'S', '6': 'G', '8': 'B' },
  LETTER_TO_DIGIT: { 'O': '0', 'I': '1', 'Z': '2', 'S': '5', 'G': '6', 'B': '8', 'D': '0', 'Q': '0' },
};

function isDigit(c) { return c >= '0' && c <= '9'; }
function isAlpha(c) { return /[A-Z]/.test(c); }

/**
 * Cleans a raw OCR token: strips separators/spaces, uppercases.
 */
function cleanToken(raw) {
  return (raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/**
 * Applies position-aware OCR confusion correction for a given pattern layout.
 * pattern: array of 'L' (letter) or 'D' (digit) slots.
 */
function applyConfusionFix(token, pattern) {
  if (token.length !== pattern.length) return token;
  const chars = token.split('');
  for (let i = 0; i < chars.length; i++) {
    const want = pattern[i];
    const c = chars[i];
    if (want === 'L' && isDigit(c)) {
      chars[i] = OCR_CONFUSIONS.DIGIT_TO_LETTER[c] || c;
    } else if (want === 'D' && isAlpha(c)) {
      chars[i] = OCR_CONFUSIONS.LETTER_TO_DIGIT[c] || c;
    }
  }
  return chars.join('');
}

const PLATE_PATTERNS = [
  { name: 'standard2', pattern: 'LLDDLLDDDD'.split(''), regex: /^[A-Z]{2}\d{2}[A-Z]{2}\d{4}$/, score: 100 }, // MH12AB1234
  { name: 'standard1', pattern: 'LLDDLDDDD'.split(''),  regex: /^[A-Z]{2}\d{2}[A-Z]\d{4}$/,    score: 95 },  // MH12A1234 (older single-letter series)
  { name: 'bh',        pattern: 'DDLLDDDDLL'.split(''), regex: /^\d{2}BH\d{4}[A-Z]{2}$/,        score: 98 },  // 22BH1234AA
  { name: 'trailer',   pattern: 'LLDDDDLL'.split(''),   regex: /^[A-Z]{2}\d{4}[A-Z]{2}$/,       score: 90 },  // simplified 2L4D2L
];

/**
 * Scores a cleaned token against known Indian plate patterns,
 * applying confusion correction per pattern. Returns best { plate, score, patternName } or null.
 */
function matchPlate(token) {
  const cleaned = cleanToken(token);
  if (cleaned.length < 8 || cleaned.length > 10) return null;

  let best = null;
  for (const p of PLATE_PATTERNS) {
    if (Math.abs(p.pattern.length - cleaned.length) > 1) continue;
    const fixed = applyConfusionFix(cleaned, p.pattern);
    if (p.regex.test(fixed)) {
      // Prefer exact length matches with highest pattern score
      const lengthBonus = fixed.length === p.pattern.length ? 10 : 0;
      const score = p.score + lengthBonus;
      if (!best || score > best.score) {
        best = { plate: fixed, score, patternName: p.name };
      }
    }
  }
  return best;
}

/**
 * Runs on-device ML Kit text recognition on the image URI and extracts the
 * best-matching Indian vehicle plate. Returns:
 *   { ok: true,  plate, candidates }  — at least one plate found
 *   { ok: false, reason }             — no readable plate / OCR unavailable
 */
export async function scanPlateFromImage(imageUri) {
  if (!imageUri) return { ok: false, reason: 'No image provided.' };

  const mlKit = await loadMlKit();
  if (!mlKit) {
    return { ok: false, reason: 'Text recognition is unavailable on this build. Please enter the plate manually.' };
  }

  try {
    const result = await mlKit.recognize(imageUri);
    const lines = (result?.text || '')
      .split('\n')
      .map((l) => cleanToken(l))
      .filter((l) => l.length >= 6);

    // Also try concatenating adjacent line pairs (plates sometimes split across 2 lines)
    const tokens = [...lines];
    for (let i = 0; i < lines.length - 1; i++) {
      tokens.push(lines[i] + lines[i + 1]);
    }

    const matches = [];
    const seen = new Set();
    for (const tok of tokens) {
      const m = matchPlate(tok);
      if (m && !seen.has(m.plate)) {
        seen.add(m.plate);
        matches.push(m);
      }
    }

    if (matches.length === 0) {
      return { ok: false, reason: 'No readable number plate found. Try a clearer, closer photo or enter it manually.' };
    }

    matches.sort((a, b) => b.score - a.score);
    return { ok: true, plate: matches[0].plate, candidates: matches.map((m) => m.plate) };
  } catch (e) {
    console.warn('scanPlateFromImage OCR error:', e);
    return { ok: false, reason: 'Could not read the image. Please try again or enter the plate manually.' };
  }
}