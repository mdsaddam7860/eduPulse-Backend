export type Lang = 'en' | 'hi';

export function parseLang(header?: string | null): Lang {
  if (!header) return 'en';
  const normalized = header.toLowerCase();
  if (normalized.startsWith('hi') || normalized.includes(',hi')) return 'hi';
  return 'en';
}

const messages: Record<string, Record<Lang, string>> = {
  INVALID_OTP: {
    en: 'That code is not correct. Please try again.',
    hi: 'यह कोड सही नहीं है। कृपया फिर से प्रयास करें।',
  },
  OTP_EXPIRED: {
    en: 'This verification code has expired. Please request a new one.',
    hi: 'यह सत्यापन कोड समाप्त हो गया है। कृपया नया कोड मांगें।',
  },
  OTP_ATTEMPTS_EXCEEDED: {
    en: 'Too many incorrect attempts. Please request a new code.',
    hi: 'बहुत अधिक गलत प्रयास। कृपया नया कोड मांगें।',
  },
  OTP_MAX_ATTEMPTS: {
    en: 'Too many incorrect attempts. Please request a new code.',
    hi: 'बहुत अधिक गलत प्रयास। कृपया नया कोड मांगें।',
  },
  MOBILE_ALREADY_IN_USE: {
    en: 'This mobile number is already linked to another account.',
    hi: 'यह मोबाइल नंबर पहले से किसी अन्य खाते से जुड़ा है।',
  },
  SAME_MOBILE: {
    en: 'New mobile number must be different from your current number.',
    hi: 'नया मोबाइल नंबर आपके वर्तमान नंबर से अलग होना चाहिए।',
  },
  MATERIAL_NOT_FOUND: {
    en: 'Study material not found.',
    hi: 'अध्ययन सामग्री नहीं मिली।',
  },
  INVALID_FILE_TYPE: {
    en: 'Only valid PDF files are supported.',
    hi: 'केवल मान्य PDF फ़ाइलें समर्थित हैं।',
  },
  NOT_ENROLLED: {
    en: 'You are not enrolled in the batch for this live session.',
    hi: 'आप इस लाइव सत्र के बैच में नामांकित नहीं हैं।',
  },
  MEETING_CANCELLED: {
    en: 'This live class has been cancelled or is offline.',
    hi: 'यह लाइव क्लास रद्द कर दी गई है या ऑफ़लाइन है।',
  },
  MEETING_NOT_ACTIVE: {
    en: 'This live class is not open for joining yet.',
    hi: 'यह लाइव क्लास अभी जुड़ने के लिए खुली नहीं है।',
  },
  ZOOM_AUTH_FAILED: {
    en: 'Zoom authentication failed. Please check Zoom S2S credentials.',
    hi: 'ज़ूम प्रमाणीकरण विफल रहा।',
  },
  ZOOM_MISSING_SCOPE: {
    en: 'Zoom app is missing required meeting permissions.',
    hi: 'ज़ूम ऐप में आवश्यक अनुमतियाँ नहीं हैं।',
  },
  ZOOM_HOST_NOT_FOUND: {
    en: 'Zoom host user or meeting was not found.',
    hi: 'ज़ूम होस्ट या मीटिंग नहीं मिली।',
  },
  ZOOM_RATE_LIMITED: {
    en: 'Zoom rate limit exceeded. Please try again shortly.',
    hi: 'ज़ूम दर सीमा पार हो गई। कृपया थोड़ी देर बाद प्रयास करें।',
  },
  ZOOM_API_ERROR: {
    en: 'Unable to communicate with Zoom right now.',
    hi: 'अभी ज़ूम से संपर्क नहीं हो सका।',
  },
  INVALID_ZOOM_URL: {
    en: 'Invalid Zoom meeting URL. Could not parse meeting number.',
    hi: 'अमान्य ज़ूम मीटिंग URL।',
  },
  QR_INVALID: {
    en: 'Invalid or tampered ID card QR code.',
    hi: 'अमान्य या छेड़छाड़ किया गया आईडी कार्ड QR कोड।',
  },
  QR_EXPIRED: {
    en: 'This student ID card has expired.',
    hi: 'यह छात्र आईडी कार्ड समाप्त हो चुका है।',
  },
  LEAVE_OVERLAP: {
    en: 'A leave request already exists for overlapping dates.',
    hi: 'इन तिथियों के लिए पहले से एक अवकाश अनुरोध मौजूद है।',
  },
  ASSIGNMENT_CLOSED: {
    en: 'Submission window for this assignment has closed.',
    hi: 'इस असाइनमेंट के लिए जमा करने की समय सीमा समाप्त हो गई है।',
  },
  INVALID_CREDENTIALS: {
    en: 'Invalid roll number or password.',
    hi: 'अमान्य रोल नंबर या पासवर्ड।',
  },
  ACCOUNT_LOCKED: {
    en: 'Too many failed attempts. Please try again later.',
    hi: 'बहुत अधिक असफल प्रयास। कृपया बाद में पुनः प्रयास करें।',
  },
  SESSION_REVOKED: {
    en: 'You were signed out because your account was used on another device.',
    hi: 'आपको साइन आउट कर दिया गया है क्योंकि आपका खाता किसी अन्य डिवाइस पर उपयोग किया गया था।',
  },
  DEVICE_ID_REQUIRED: {
    en: 'Device identifier header (X-Device-Id) is required.',
    hi: 'डिवाइस पहचान हेडर (X-Device-Id) आवश्यक है।',
  },
  UNAUTHORIZED: {
    en: 'Authentication required. Please sign in again.',
    hi: 'प्रमाणीकरण आवश्यक है। कृपया फिर से साइन इन करें।',
  },
  FORBIDDEN: {
    en: 'You do not have permission to perform this action.',
    hi: 'आपको यह कार्य करने की अनुमति नहीं है।',
  },
  NOT_FOUND: {
    en: 'The requested resource was not found.',
    hi: 'अनुरोधित संसाधन नहीं मिला।',
  },
  VALIDATION_ERROR: {
    en: 'Please check the submitted fields and try again.',
    hi: 'कृपया दर्ज की गई जानकारी जांचें और पुनः प्रयास करें।',
  },
  FIELD_NOT_EDITABLE: {
    en: 'One or more fields cannot be edited by students.',
    hi: 'इनमें से एक या अधिक फ़ील्ड छात्र द्वारा संपादित नहीं किए जा सकते।',
  },
  INVALID_EMAIL: {
    en: 'Please enter a valid email address.',
    hi: 'कृपया एक मान्य ईमेल पता दर्ज करें।',
  },
  EMAIL_IN_USE: {
    en: 'This email address is already linked to another account.',
    hi: 'यह ईमेल पता पहले से किसी अन्य खाते से जुड़ा है।',
  },
  FILE_TOO_LARGE: {
    en: 'File size exceeds the maximum allowed limit.',
    hi: 'फ़ाइल का आकार अनुमत सीमा से अधिक है।',
  },
  UNSUPPORTED_IMAGE: {
    en: 'Only JPEG, PNG, and WebP images are supported.',
    hi: 'केवल JPEG, PNG और WebP छवियाँ समर्थित हैं।',
  },
  INVALID_RANGE: {
    en: 'Invalid date range. Maximum allowed span is 42 days.',
    hi: 'अमान्य तिथि सीमा। अधिकतम 42 दिनों की अनुमति है।',
  },
  RANGE_NOT_ALLOWED: {
    en: 'Requested schedule range is outside the allowed window.',
    hi: 'अनुरोधित समय-सारणी सीमा अनुमत अवधि से बाहर है।',
  },
  INVALID_MONTH: {
    en: 'Invalid month format. Expected YYYY-MM.',
    hi: 'अमान्य माह प्रारूप। YYYY-MM अपेक्षित है।',
  },
  MONTH_NOT_AVAILABLE: {
    en: 'Attendance is not available for the selected month.',
    hi: 'चयनित माह के लिए उपस्थिति उपलब्ध नहीं है।',
  },
  FOCUS_INVALID: {
    en: 'Focus session details could not be validated.',
    hi: 'फ़ोकस सत्र का विवरण सत्यापित नहीं हो सका।',
  },
  ALREADY_PAID: {
    en: 'This installment has already been paid.',
    hi: 'इस किस्त का भुगतान पहले ही हो चुका है।',
  },
  PAYMENT_PENDING_CAPTURE: {
    en: 'Payment is still processing. Please retry in a moment.',
    hi: 'भुगतान अभी प्रक्रिया में है। कृपया कुछ क्षण बाद पुनः प्रयास करें।',
  },
  PAYMENT_SIGNATURE_INVALID: {
    en: 'Payment verification failed.',
    hi: 'भुगतान सत्यापन विफल रहा।',
  },
  TOO_MANY_REQUESTS: {
    en: 'Too many requests. Please wait a moment before trying again.',
    hi: 'बहुत अधिक अनुरोध। कृपया थोड़ी देर बाद पुनः प्रयास करें।',
  },
  INTERNAL_ERROR: {
    en: 'Something went wrong on our end. Please try again.',
    hi: 'हमारी ओर से कुछ गड़बड़ हुई। कृपया पुनः प्रयास करें।',
  },
};

export function t(code: string, lang: Lang = 'en', fallback?: string): string {
  const entry = messages[code];
  if (entry) return entry[lang];
  const defaultMsg = messages.INTERNAL_ERROR?.[lang] ?? 'Something went wrong.';
  return fallback ?? defaultMsg;
}

export interface ReceiptLabelSet {
  title: string;
  receiptNo: string;
  date: string;
  studentName: string;
  rollNo: string;
  batch: string;
  installment: string;
  method: string;
  transactionId: string;
  amountPaid: string;
  status: string;
  paid: string;
  gstin: string;
  footer: string;
}

export const receiptLabels: Record<Lang, ReceiptLabelSet> = {
  en: {
    title: 'FEE PAYMENT RECEIPT',
    receiptNo: 'Receipt No',
    date: 'Payment Date',
    studentName: 'Student Name',
    rollNo: 'Roll Number',
    batch: 'Batch',
    installment: 'Installment',
    method: 'Payment Method',
    transactionId: 'Transaction / Ref ID',
    amountPaid: 'Amount Paid (INR)',
    status: 'Status',
    paid: 'PAID',
    gstin: 'GSTIN',
    footer: 'This is a computer-generated receipt and does not require a physical signature.',
  },
  hi: {
    title: 'शुल्क भुगतान रसीद',
    receiptNo: 'रसीद संख्या',
    date: 'भुगतान तिथि',
    studentName: 'छात्र का नाम',
    rollNo: 'रोल नंबर',
    batch: 'बैच',
    installment: 'किस्त',
    method: 'भुगतान माध्यम',
    transactionId: 'लेनदेन / संदर्भ आईडी',
    amountPaid: 'भुगतान राशि (INR)',
    status: 'स्थिति',
    paid: 'भुगतान पूर्ण',
    gstin: 'जीएसटीआईएन',
    footer: 'यह कंप्यूटर जनित रसीद है और इस पर भौतिक हस्ताक्षर की आवश्यकता नहीं है।',
  },
};
