module.exports = {
  DEPARTMENTS: ["Human Resources", "Engineering", "Product", "Marketing", "Operations"],
  MAX_UPLOAD_BYTES: 20 * 1024 * 1024,
  // Above this many characters of extracted text we refuse instead of silently truncating.
  MAX_EXTRACTED_CHARS: 300000,
  MIN_EXTRACTED_CHARS: 40,
};
