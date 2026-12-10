const path = require('path');
const crypto = require('crypto');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');
const { getSupabaseClient, isSupabaseConfigured } = require('../config/supabase');

let bucketVerified = false;

const MIME_EXTENSION_FALLBACK = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/heic': '.heic',
  'image/heif': '.heif',
  'application/pdf': '.pdf',
};

const ensureExpenseBucket = async (supabase) => {
  if (bucketVerified) return;

  const bucketName = env.supabase.expenseBucket;
  const { data, error } = await supabase.storage.getBucket(bucketName);

  if (error || !data) {
    const { error: createErr } = await supabase.storage.createBucket(
      bucketName,
      {
        public: env.supabase.bucketPublic,
        fileSizeLimit: env.expenses.maxBillFileSizeMb * 1024 * 1024,
      }
    );

    if (createErr && !/already exists/i.test(createErr.message || '')) {
      throw new ApiError(
        500,
        `Failed to initialize Supabase bucket "${bucketName}": ${createErr.message}`
      );
    }
  }

  bucketVerified = true;
};

const uploadBillFiles = async (files, userId) => {
  if (!Array.isArray(files) || files.length === 0) {
    return [];
  }

  const supabase = getSupabaseClient();
  const bucketName = env.supabase.expenseBucket;
  await ensureExpenseBucket(supabase);

  const uploadedBills = [];

  try {
    for (const file of files) {
      const origExt = path
        .extname(file.originalname || '')
        .toLowerCase()
        .replace(/[^a-z0-9.]/g, '');
      const ext = origExt || MIME_EXTENSION_FALLBACK[file.mimetype] || '.jpg';
      const uniqueName = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
      const storagePath = `bills/${userId}/${uniqueName}`;

      const { error: uploadError } = await supabase.storage
        .from(bucketName)
        .upload(storagePath, file.buffer, {
          contentType: file.mimetype,
          upsert: false,
        });

      if (uploadError) {
        throw new ApiError(
          502,
          `Failed to upload bill "${file.originalname}" to Supabase: ${uploadError.message}`
        );
      }

      let fileUrl = '';
      if (env.supabase.bucketPublic) {
        const { data: pubData } = supabase.storage
          .from(bucketName)
          .getPublicUrl(storagePath);
        fileUrl = pubData?.publicUrl || '';
      } else {
        const { data: signedData, error: signErr } = await supabase.storage
          .from(bucketName)
          .createSignedUrl(storagePath, env.supabase.signedUrlExpiresIn);
        if (signErr) {
          throw new ApiError(502, `Failed to sign bill URL: ${signErr.message}`);
        }
        fileUrl = signedData?.signedUrl || '';
      }

      uploadedBills.push({
        url: fileUrl,
        storagePath,
        fileName: file.originalname || uniqueName,
        mimeType: file.mimetype,
        sizeBytes: file.size,
        uploadedAt: new Date(),
      });
    }

    return uploadedBills;
  } catch (err) {
    // Roll back any files uploaded before the failure
    if (uploadedBills.length > 0) {
      await deleteBillFiles(uploadedBills.map((b) => b.storagePath));
    }
    throw err;
  }
};

const deleteBillFiles = async (storagePaths = []) => {
  const validPaths = (storagePaths || []).filter(Boolean);
  if (validPaths.length === 0 || !isSupabaseConfigured()) {
    return;
  }

  try {
    const supabase = getSupabaseClient();
    await supabase.storage.from(env.supabase.expenseBucket).remove(validPaths);
  } catch (err) {
    console.error('[Supabase] Failed to delete bill files:', err.message);
  }
};

module.exports = {
  uploadBillFiles,
  deleteBillFiles,
};
