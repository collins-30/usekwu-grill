import { auth } from './firebase';

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000';

export interface ApiErrorDetail {
  path: string;
  message: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly details?: ApiErrorDetail[],
  ) {
    super(message);
  }
}

/** Human-readable message for any error thrown by apiFetch (or anything else). */
export function describeError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.details?.length) {
      return error.details.map((d) => (d.path ? `${d.path}: ${d.message}` : d.message)).join('\n');
    }
    return error.message;
  }
  return error instanceof Error ? error.message : 'Something went wrong';
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** Calls the Usekwu API with the signed-in user's Firebase ID token. */
export async function apiFetch<T>(
  path: string,
  method: Method = 'GET',
  body?: unknown,
): Promise<T> {
  // getIdToken() returns a cached token and refreshes it automatically when it is about to expire
  const token = await auth.currentUser?.getIdToken();

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, `Cannot reach the API at ${API_URL}. Is it running?`);
  }

  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => null)) as {
    message?: string;
    details?: ApiErrorDetail[];
  } | null;
  if (!res.ok) {
    throw new ApiError(
      res.status,
      data?.message ?? `Request failed (${res.status})`,
      data?.details,
    );
  }
  return data as T;
}

export interface UploadedImage {
  id: string;
  url: string;
  mimeType: string;
  sizeBytes: number;
}

/** Uploads a photo (already shrunk in the browser) and returns its public link. */
export async function uploadImage(photo: Blob): Promise<UploadedImage> {
  const token = await auth.currentUser?.getIdToken();

  let res: Response;
  try {
    res = await fetch(`${API_URL}/admin/images`, {
      method: 'POST',
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        'Content-Type': photo.type || 'image/jpeg',
      },
      body: photo,
    });
  } catch {
    throw new ApiError(0, `Cannot reach the API at ${API_URL}. Is it running?`);
  }

  const data = (await res.json().catch(() => null)) as {
    image?: UploadedImage;
    message?: string;
  } | null;
  if (!res.ok || !data?.image) {
    throw new ApiError(res.status, data?.message ?? `Upload failed (${res.status})`);
  }
  return data.image;
}
