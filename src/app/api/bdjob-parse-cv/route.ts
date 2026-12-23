import { NextRequest, NextResponse } from 'next/server';

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp'
]);

const MAX_BASE64_CHARS = 5_800_000; // ~4.2 MB binary

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization'
};

const EXTRACTION_PROMPT = `You are a precision data extractor for Bangladesh job application profiles (Teletalk, AllJobs, BDJobs, Bangladesh Bank, Private & Corporate portals).
Analyze the attached CV, resume, or previous job application document (PDF or image, in English and/or Bangla) and extract ONLY factual information explicitly present in the document into the exact JSON structure below.

STRICT RULES:
1. NEVER invent, guess, or fabricate any missing information. If a field is not present in the document, set it to "" (empty string), false, or [] (empty array).
2. Dates:
   - "basic.dob" MUST be formatted as "DD-MM-YYYY" (e.g., "11-11-2005").
   - All other dates (passportExpiryDate, drivingLicenseValidity, fromDate, toDate, startDate, endDate, issueDate, expiredDate) MUST be formatted as "YYYY-MM-DD" (e.g., "2024-05-01"). If only year/month is given, use "YYYY-MM-01".
3. Conditional IDs:
   - Set nidStatus="Yes" ONLY if a National ID number is present; otherwise "No" and nidNumber="".
   - Set birthRegStatus="Yes" ONLY if a Birth Registration number is present; otherwise "No" and birthRegNumber="".
   - Set passportStatus="Yes" ONLY if a Passport number is present; otherwise "No" and passportNumber="".
   - Set drivingLicenseStatus="Yes" ONLY if a Driving License number is present; otherwise "No" and drivingLicenseNumber="".
4. Education:
   - For jsc: exam should be one of "JSC", "JDC", "Class Eight", "Junior Scholarship", "Class Eight Equivalent" (or "").
   - For ssc: exam should be one of "S.S.C", "Dakhil", "S.S.C Vocational", "O Level/Cambridge", "S.S.C Equivalent", "Dakhil Vocational" (or "").
   - For hsc: exam should be one of "H.S.C", "Alim", "Business Management", "Diploma-in-Engineering", "A Level/Sr. Cambridge", "H.S.C Equivalent", "Diploma in Medical Technology", "H.S.C Vocational" (or "").
   - For jsc/ssc/hsc result: use "GPA(out of 5)", "GPA(out of 4)", "1st Division", "2nd Division", "3rd Division", or "Passed" (or "").
   - For graduation/masters result: use "CGPA(out of 4)", "CGPA(out of 5)", "1st Class", "2nd Class", "3rd Class", or "Passed" (or "").
   - Set education.<level>.enabled = true ONLY if that level has extracted data.
5. Keep jobExperiences[].description concise (max 300 characters).
6. Return ONLY valid JSON matching this exact schema:
{
  "basic": {
    "name_en": "",
    "name_bn": "",
    "father_en": "",
    "father_bn": "",
    "mother_en": "",
    "mother_bn": "",
    "dob": "",
    "nationality": "Bangladeshi",
    "religion": "",
    "gender": "",
    "nidStatus": "No",
    "nidNumber": "",
    "birthRegStatus": "No",
    "birthRegNumber": "",
    "passportStatus": "No",
    "passportNumber": "",
    "passportExpiryDate": "",
    "drivingLicenseStatus": "No",
    "drivingLicenseNumber": "",
    "drivingLicenseValidity": "",
    "marital_status": "",
    "mobile": "",
    "email": "",
    "quota": "Not Applicable",
    "dept_status": "Not Applicable",
    "careerObjective": "",
    "careerSummary": ""
  },
  "address": {
    "present": { "care_of": "", "village": "", "district": "", "upazila": "", "post_office": "", "post_code": "" },
    "same_as_present": false,
    "permanent": { "care_of": "", "village": "", "district": "", "upazila": "", "post_office": "", "post_code": "" }
  },
  "education": {
    "jsc": { "enabled": false, "exam": "", "board": "", "roll": "", "result": "", "gpa": "", "institute": "", "year": "" },
    "ssc": { "enabled": false, "exam": "", "board": "", "roll": "", "result": "", "gpa": "", "group": "", "year": "" },
    "hsc": { "enabled": false, "exam": "", "board": "", "roll": "", "result": "", "gpa": "", "group": "", "year": "" },
    "graduation": { "enabled": false, "exam": "", "subject": "", "university": "", "result": "", "gpa": "", "year": "", "duration": "" },
    "masters": { "enabled": false, "exam": "", "subject": "", "university": "", "result": "", "gpa": "", "year": "", "duration": "" }
  },
  "hasExperience": false,
  "jobExperiences": [
    { "employedOn": "", "industryType": "", "organization": "", "department": "", "designation": "", "address": "", "fromDate": "", "toDate": "", "currentlyWorking": false, "description": "" }
  ],
  "trainings": [
    { "trainingName": "", "instituteName": "", "startDate": "", "endDate": "", "courseDescription": "" }
  ],
  "certificates": [
    { "certificateName": "", "provider": "", "issueDate": "", "expiredDate": "" }
  ],
  "languages": [
    { "language": "", "reading": "High", "writing": "High", "speaking": "Medium", "listening": "High" }
  ],
  "references": [
    { "name": "", "organization": "", "designation": "", "address": "", "mobile": "", "email": "" }
  ],
  "skills": [],
  "otherQualifications": {
    "retiredArmedForces": "No",
    "heightStatus": "No",
    "bodyHeight": "",
    "weightStatus": "No",
    "bodyWeight": "",
    "normalChestStatus": "No",
    "chestSize": "",
    "expandedChestStatus": "No",
    "expandedChestSize": ""
  }
}`;

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(req: NextRequest) {
  try {
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      return NextResponse.json(
        { ok: false, error: 'AI Scanner is not configured on the server yet (missing GEMINI_API_KEY).' },
        { status: 503, headers: CORS_HEADERS }
      );
    }

    const authHeader = req.headers.get('authorization') || '';
    if (!authHeader.startsWith('Bearer ') || authHeader.length < 30) {
      return NextResponse.json(
        { ok: false, error: 'Please sign in with Google in the extension before using AI Scan.' },
        { status: 401, headers: CORS_HEADERS }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body.base64Data !== 'string') {
      return NextResponse.json(
        { ok: false, error: 'Missing document data.' },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const rawMime = String(body.mimeType || 'application/pdf').toLowerCase();
    const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
    if (!ALLOWED_MIME_TYPES.has(rawMime)) {
      return NextResponse.json(
        { ok: false, error: 'Unsupported file type. Upload a PDF, JPG, PNG, or WebP file.' },
        { status: 400, headers: CORS_HEADERS }
      );
    }

    const cleanBase64 = body.base64Data.replace(/^data:[^;]+;base64,/, '').trim();
    if (!cleanBase64 || cleanBase64.length > MAX_BASE64_CHARS) {
      return NextResponse.json(
        { ok: false, error: 'File is too large. Please upload a PDF or image under 4 MB.' },
        { status: 413, headers: CORS_HEADERS }
      );
    }

    const geminiUrl =
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent';

    const geminiRes = await fetch(geminiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              { text: EXTRACTION_PROMPT },
              {
                inline_data: {
                  mime_type: mimeType,
                  data: cleanBase64
                }
              }
            ]
          }
        ],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json'
        }
      })
    });

    if (!geminiRes.ok) {
      const errBody = await geminiRes.json().catch(() => ({}));
      const msg = errBody?.error?.message || `Gemini API returned HTTP ${geminiRes.status}`;
      return NextResponse.json(
        { ok: false, error: `AI extraction failed: ${msg}` },
        { status: 502, headers: CORS_HEADERS }
      );
    }

    const geminiData = await geminiRes.json();
    const rawText = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    if (!rawText) {
      return NextResponse.json(
        { ok: false, error: 'AI returned an empty response. Please try a clearer PDF or image.' },
        { status: 502, headers: CORS_HEADERS }
      );
    }

    let parsed: Record<string, unknown>;
    try {
      const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
      parsed = JSON.parse(cleaned);
    } catch {
      return NextResponse.json(
        { ok: false, error: 'Could not parse AI structured output. Please try again.' },
        { status: 502, headers: CORS_HEADERS }
      );
    }

    return NextResponse.json(
      { ok: true, profile: parsed },
      { status: 200, headers: CORS_HEADERS }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    return NextResponse.json(
      { ok: false, error: message },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
