const multer = require('multer');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');

const ALLOWED_BILL_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'application/pdf',
]);

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

const maxFileSizeBytes = env.expenses.maxBillFileSizeMb * 1024 * 1024;
const maxBillCount = env.expenses.maxBillsPerExpense;
const maxSitePhotoCount = 3;

const billMulter = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: maxFileSizeBytes,
    files: maxBillCount,
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_BILL_MIME_TYPES.has(file.mimetype)) {
      return cb(
        new ApiError(
          400,
          `Unsupported file type "${file.mimetype}". Allowed bill formats: JPEG, PNG, WEBP, HEIC, or PDF.`
        )
      );
    }
    cb(null, true);
  },
}).fields([
  { name: 'bill', maxCount: maxBillCount },
  { name: 'bills', maxCount: maxBillCount },
]);

const sitePhotoMulter = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: maxFileSizeBytes,
    files: maxSitePhotoCount,
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_IMAGE_MIME_TYPES.has(file.mimetype)) {
      return cb(
        new ApiError(
          400,
          `Unsupported image type "${file.mimetype}". Allowed site photo formats: JPEG, PNG, WEBP, or HEIC.`
        )
      );
    }
    cb(null, true);
  },
}).fields([
  { name: 'sitePhoto', maxCount: maxSitePhotoCount },
  { name: 'sitePhotos', maxCount: maxSitePhotoCount },
  { name: 'photo', maxCount: maxSitePhotoCount },
  { name: 'photos', maxCount: maxSitePhotoCount },
]);

const uploadExpenseBills = (req, res, next) => {
  billMulter(req, res, (err) => {
    if (err) {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return next(
            new ApiError(
              400,
              `Bill file exceeds the ${env.expenses.maxBillFileSizeMb}MB size limit.`
            )
          );
        }
        if (
          err.code === 'LIMIT_FILE_COUNT' ||
          err.code === 'LIMIT_UNEXPECTED_FILE'
        ) {
          return next(
            new ApiError(
              400,
              `You can upload up to ${maxBillCount} bill photographs using field name "bills" (or "bill").`
            )
          );
        }
        return next(new ApiError(400, err.message));
      }
      return next(err);
    }

    const combinedFiles = [
      ...((req.files && req.files.bill) || []),
      ...((req.files && req.files.bills) || []),
    ];

    if (combinedFiles.length > maxBillCount) {
      return next(
        new ApiError(
          400,
          `Maximum ${maxBillCount} bill photographs allowed per expense.`
        )
      );
    }

    req.billFiles = combinedFiles;
    next();
  });
};

const uploadSitePhotos = (req, res, next) => {
  const contentType = req.headers['content-type'] || '';
  if (!contentType.includes('multipart/form-data')) {
    req.sitePhotoFiles = [];
    return next();
  }

  sitePhotoMulter(req, res, (err) => {
    if (err) {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return next(
            new ApiError(
              400,
              `Site photo exceeds the ${env.expenses.maxBillFileSizeMb}MB size limit.`
            )
          );
        }
        if (
          err.code === 'LIMIT_FILE_COUNT' ||
          err.code === 'LIMIT_UNEXPECTED_FILE'
        ) {
          return next(
            new ApiError(
              400,
              `Upload up to ${maxSitePhotoCount} site photographs using field name "sitePhoto" (or "photo").`
            )
          );
        }
        return next(new ApiError(400, err.message));
      }
      return next(err);
    }

    const combinedFiles = [
      ...((req.files && req.files.sitePhoto) || []),
      ...((req.files && req.files.sitePhotos) || []),
      ...((req.files && req.files.photo) || []),
      ...((req.files && req.files.photos) || []),
    ];

    if (combinedFiles.length > maxSitePhotoCount) {
      return next(
        new ApiError(
          400,
          `Maximum ${maxSitePhotoCount} site photographs allowed per check-in.`
        )
      );
    }

    req.sitePhotoFiles = combinedFiles;
    next();
  });
};

module.exports = {
  uploadExpenseBills,
  uploadSitePhotos,
  ALLOWED_BILL_MIME_TYPES,
  ALLOWED_IMAGE_MIME_TYPES,
};
