/**
 * Native Android/iOS media, document, clipboard and share helpers.
 *
 * All calls wrap Expo SDK 58 modules cleanly so web and Jest runtimes fail
 * gracefully rather than crashing on import.
 */

import { Platform } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';

export const MAX_ATTACHMENT_BYTES = 12 * 1024 * 1024;

export interface PickedImageAsset {
  uri: string;
  mimeType: string;
  fileName: string;
}

export async function pickImageFromLibrary(): Promise<PickedImageAsset | null> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) return null;
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: false,
    quality: 0.82,
  });
  if (result.canceled || !result.assets?.length) return null;
  const asset = result.assets[0];
  return {
    uri: asset.uri,
    mimeType: asset.mimeType || 'image/jpeg',
    fileName: asset.fileName || `photo_${Date.now()}.jpg`,
  };
}

export async function captureImageWithCamera(): Promise<PickedImageAsset | null> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) return null;
  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    allowsEditing: false,
    quality: 0.82,
  });
  if (result.canceled || !result.assets?.length) return null;
  const asset = result.assets[0];
  return {
    uri: asset.uri,
    mimeType: asset.mimeType || 'image/jpeg',
    fileName: asset.fileName || `camera_${Date.now()}.jpg`,
  };
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let result = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triple = (a << 16) | (b << 8) | c;
    result +=
      chars[(triple >> 18) & 63] +
      chars[(triple >> 12) & 63] +
      (i + 1 < bytes.length ? chars[(triple >> 6) & 63] : '=') +
      (i + 2 < bytes.length ? chars[triple & 63] : '=');
  }
  return result;
}

async function fileUriToBase64(uri: string): Promise<{ base64: string; bytesLength: number }> {
  if (Platform.OS !== 'web') {
    try {
      const file = new File(uri);
      const base64 = await file.base64();
      const approxBytes = Math.floor((base64.length * 3) / 4);
      return { base64, bytesLength: approxBytes };
    } catch {
      /* fallback to fetch if SAF URI needs stream read */
    }
  }
  const res = await fetch(uri);
  const buffer = await res.arrayBuffer();
  return { base64: arrayBufferToBase64(buffer), bytesLength: buffer.byteLength };
}

export async function imageUriToDataUrl(uri: string, mimeType = 'image/jpeg'): Promise<string> {
  const { base64, bytesLength } = await fileUriToBase64(uri);
  if (bytesLength > MAX_ATTACHMENT_BYTES) {
    throw new Error('ATTACHMENT_TOO_LARGE');
  }
  return `data:${mimeType};base64,${base64}`;
}

export interface PickedPdfResult {
  name: string;
  dataUrl: string;
  sizeBytes: number;
}

export async function pickPdfAsDataUrl(): Promise<PickedPdfResult | null> {
  const picked = await DocumentPicker.getDocumentAsync({
    type: 'application/pdf',
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (picked.canceled || !picked.assets?.length) return null;
  const asset = picked.assets[0];
  if (typeof asset.size === 'number' && asset.size > MAX_ATTACHMENT_BYTES) {
    throw new Error('ATTACHMENT_TOO_LARGE');
  }
  const { base64, bytesLength } = await fileUriToBase64(asset.uri);
  if (bytesLength > MAX_ATTACHMENT_BYTES) {
    throw new Error('ATTACHMENT_TOO_LARGE');
  }
  return {
    name: asset.name || 'document.pdf',
    dataUrl: `data:application/pdf;base64,${base64}`,
    sizeBytes: bytesLength,
  };
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    return await Clipboard.setStringAsync(text);
  } catch {
    return false;
  }
}

export async function shareTextFile(options: {
  filename: string;
  content: string;
  mimeType: string;
  dialogTitle?: string;
}): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const available = await Sharing.isAvailableAsync();
  if (!available) return false;

  const safeName = options.filename.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 80) || 'export.html';
  const target = new File(Paths.cache, safeName);
  if (target.exists) {
    try {
      target.delete();
    } catch {
      /* overwrite attempt below */
    }
  }
  target.create({ overwrite: true });
  await target.write(options.content);
  await Sharing.shareAsync(target.uri, {
    mimeType: options.mimeType,
    dialogTitle: options.dialogTitle,
  });
  return true;
}
