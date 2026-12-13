import { File as ExpoFile } from 'expo-file-system';
import { Platform } from 'react-native';

import { assertSupabaseConfigured, supabase } from '@/lib/supabase';
import { MAX_IMAGE_SIZE_BYTES, validateImageUpload } from '@/utils/validation';

export interface PickedImageAsset {
  uri: string;
  fileSize?: number | null;
  mimeType?: string | null;
}

const signedUrlCache = new Map<string, { url: string; expiresAt: number }>();

function resolveExtension(asset: PickedImageAsset): string {
  const mime = asset.mimeType?.toLowerCase();
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  return 'jpg';
}

function resolveMimeType(asset: PickedImageAsset): string {
  if (asset.mimeType) return asset.mimeType.toLowerCase();
  const ext = resolveExtension(asset);
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  return 'image/jpeg';
}

async function readImageBytes(uri: string): Promise<{ bytes: Uint8Array; size: number }> {
  if (Platform.OS !== 'web') {
    try {
      const file = new ExpoFile(uri);
      const bytes = await file.bytes();
      return { bytes, size: bytes.byteLength };
    } catch {
      // Fallback to fetch for content:// or remote URIs if needed
    }
  }

  const response = await fetch(uri);
  const buffer = await response.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  return { bytes, size: bytes.byteLength };
}

export async function uploadAvatar(userId: string, asset: PickedImageAsset): Promise<string> {
  assertSupabaseConfigured();

  const initialError = validateImageUpload(asset);
  if (initialError) {
    throw new Error(initialError);
  }

  const { bytes, size } = await readImageBytes(asset.uri);
  if (size > MAX_IMAGE_SIZE_BYTES) {
    throw new Error('Image is too large. Please choose an image under 5 MB.');
  }

  const ext = resolveExtension(asset);
  const contentType = resolveMimeType(asset);
  const path = `${userId}/avatar_${Date.now()}.${ext}`;

  const { error } = await supabase.storage.from('avatars').upload(path, bytes, {
    contentType,
    upsert: true,
  });

  if (error) {
    throw new Error(error.message || 'Failed to upload profile photo.');
  }

  const { data } = supabase.storage.from('avatars').getPublicUrl(path);
  return data.publicUrl;
}

export async function uploadChatImage(
  conversationId: string,
  senderId: string,
  asset: PickedImageAsset
): Promise<string> {
  assertSupabaseConfigured();

  const initialError = validateImageUpload(asset);
  if (initialError) {
    throw new Error(initialError);
  }

  const { bytes, size } = await readImageBytes(asset.uri);
  if (size > MAX_IMAGE_SIZE_BYTES) {
    throw new Error('Image is too large. Please choose an image under 5 MB.');
  }

  const ext = resolveExtension(asset);
  const contentType = resolveMimeType(asset);
  const filePath = `${conversationId}/${senderId}/${Date.now()}_${Math.random()
    .toString(36)
    .slice(2, 8)}.${ext}`;

  const { error } = await supabase.storage.from('chat-media').upload(filePath, bytes, {
    contentType,
    upsert: false,
  });

  if (error) {
    throw new Error(error.message || 'Failed to upload chat image.');
  }

  return filePath;
}

export async function getSignedChatMediaUrl(mediaPath: string): Promise<string> {
  if (!mediaPath) return '';
  if (mediaPath.startsWith('http://') || mediaPath.startsWith('https://')) {
    return mediaPath;
  }

  const cached = signedUrlCache.get(mediaPath);
  if (cached && cached.expiresAt > Date.now() + 60_000) {
    return cached.url;
  }

  assertSupabaseConfigured();
  const { data, error } = await supabase.storage
    .from('chat-media')
    .createSignedUrl(mediaPath, 3600);

  if (error || !data?.signedUrl) {
    throw new Error(error?.message || 'Unable to load image.');
  }

  signedUrlCache.set(mediaPath, {
    url: data.signedUrl,
    expiresAt: Date.now() + 3600 * 1000,
  });

  return data.signedUrl;
}
