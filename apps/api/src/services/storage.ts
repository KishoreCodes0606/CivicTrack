import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { v2 as cloudinary } from 'cloudinary';

export type StoredKind = 'photo' | 'document';
export type FileStorage = {
  save: (content: Buffer, kind: StoredKind) => Promise<string>;
  read: (publicId: string, kind: StoredKind) => Promise<Buffer>;
  remove: (publicId: string, kind: StoredKind) => Promise<void>;
};

/** For development. IDs are generated here, so no part of a path comes from a client. */
export const localStorageAt = (folder: string): FileStorage => ({
  save: async (content) => {
    const id = randomUUID();
    await mkdir(folder, { recursive: true });
    await writeFile(join(folder, id), content);
    return id;
  },
  read: (id) => readFile(join(folder, id)),
  remove: (id) => rm(join(folder, id), { force: true }),
});

/** Private ("authenticated") delivery: the signed link is used by this server only and never sent to a browser. */
export const cloudinaryStorage = (url: string): FileStorage => {
  const { username: api_key, password: api_secret, hostname: cloud_name } = new URL(url);
  cloudinary.config({ cloud_name, api_key, api_secret: decodeURIComponent(api_secret), secure: true });
  const resource = (kind: StoredKind) => (kind === 'photo' ? 'image' : 'raw') as 'image' | 'raw';
  return {
    save: (content, kind) => new Promise((resolve, reject) => {
      cloudinary.uploader
        .upload_stream({ folder: 'civictrack', type: 'authenticated', resource_type: resource(kind) }, (error, result) =>
          (result ? resolve(result.public_id) : reject(new Error(error?.message ?? 'Upload failed.'))))
        .end(content);
    }),
    read: async (id, kind) => {
      const res = await fetch(cloudinary.url(id, { type: 'authenticated', resource_type: resource(kind), sign_url: true, secure: true }));
      if (!res.ok) throw new Error(`File storage answered ${res.status}.`);
      return Buffer.from(await res.arrayBuffer());
    },
    remove: async (id, kind) => {
      await cloudinary.uploader.destroy(id, { type: 'authenticated', resource_type: resource(kind), invalidate: true });
    },
  };
};
