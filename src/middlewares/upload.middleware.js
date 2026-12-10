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

const maxFileSizeBytes = env.expenses.maxBillFileSizeMb * 1024 * 1024;
const maxCount = env.expenses.maxBillsPerExpense;

const multerUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: maxFileSizeBytes,
    files: maxCount,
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
  { name: 'bill', maxCount },
  { name: 'bills', maxCount },
]);

const uploadExpenseBills = (req, res, next) => {
  multerUpload(req, res, (err) => {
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
        if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
          return next(
            new ApiError(
              400,
              `You can upload up to ${maxCount} bill photographs using field name "bills" (or "bill").`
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

    if (combinedFiles.length > maxCount) {
      return next(
        new ApiError(
          400,
          `Maximum ${maxCount} bill photographs allowed per expense.`
        )
      );
    }

    req.billFiles = combinedFiles;
    next();
  });
};

module.exports = {
  uploadExpenseBills,
  ALLOWED_BILL_MIME_TYPES,
};
