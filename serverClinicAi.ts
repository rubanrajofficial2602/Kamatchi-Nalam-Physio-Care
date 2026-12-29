import { GoogleGenAI } from '@google/genai';
import type { Express, RequestHandler, Response } from 'express';
import type { ClinicCmsConfig } from './src/data/defaultCmsConfig.ts';

const AI_MODEL = 'gemini-helium';

let cachedClient: GoogleGenAI | null = null;
let cachedKey = '';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  if (!cachedClient || cachedKey !== apiKey) {
    cachedKey = apiKey;
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedClient;
}

// Lightweight per-IP sliding window rate limiter for public chat
const publicChatHits = new Map<string, number[]>();
const PUBLIC_CHAT_WINDOW_MS = 5 * 60 * 1000;
const PUBLIC_CHAT_MAX_REQ = 30;

function checkPublicRateLimit(ip: string): boolean {
  const now = Date.now();
  const key = ip || 'unknown';
  const prev = (publicChatHits.get(key) || []).filter((ts) => now - ts < PUBLIC_CHAT_WINDOW_MS);
  if (prev.length >= PUBLIC_CHAT_MAX_REQ) {
    publicChatHits.set(key, prev);
    return false;
  }
  prev.push(now);
  publicChatHits.set(key, prev);
  if (publicChatHits.size > 500) {
    for (const [k, list] of publicChatHits.entries()) {
      const alive = list.filter((ts) => now - ts < PUBLIC_CHAT_WINDOW_MS);
      if (alive.length === 0) publicChatHits.delete(k);
      else publicChatHits.set(k, alive);
    }
  }
  return true;
}

function sendAiError(res: Response, err: unknown, fallbackMessage: string): void {
  const raw = err instanceof Error ? err.message : String(err || '');
  const lower = raw.toLowerCase();
  if (lower.includes('api_key') || lower.includes('permission_denied') || lower.includes('403')) {
    res.status(503).json({
      error:
        'AI assistant is not configured yet. Please check your Gemini API key in Settings > Secrets.',
    });
    return;
  }
  if (lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
    res.status(429).json({
      error:
        'AI assistant is temporarily busy due to rate limits. Please wait a moment and try again.',
    });
    return;
  }
  res.status(502).json({ error: fallbackMessage });
}

function cleanStr(val: unknown, maxLen: number): string {
  return typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
}

function parseJsonSafe<T>(text: string | undefined): T | null {
  if (!text) return null;
  const trimmed = text.trim();
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
  try {
    return JSON.parse(unfenced) as T;
  } catch {
    return null;
  }
}

function buildPublicClinicContext(
  serverCms: ClinicCmsConfig,
  clientSummary?: Record<string, unknown>
): string {
  const brand =
    cleanStr(clientSummary?.brandName, 140) || serverCms.clinicProfile.brandName.en;
  const specialist =
    cleanStr(clientSummary?.specialistName, 140) || serverCms.clinicProfile.specialistName.en;
  const credentials =
    cleanStr(clientSummary?.credentials, 220) ||
    serverCms.clinicProfile.specialistCredentials.en;
  const hours = cleanStr(clientSummary?.hours, 220) || serverCms.clinicProfile.hoursValue.en;
  const location =
    cleanStr(clientSummary?.location, 260) || serverCms.clinicProfile.locationValue.en;
  const phone = cleanStr(clientSummary?.phone, 40) || serverCms.clinicProfile.phoneValue;
  const bio = cleanStr(clientSummary?.bio, 450) || serverCms.clinicProfile.specialistBio.en;

  const clientServices = Array.isArray(clientSummary?.services)
    ? clientSummary!.services
        .slice(0, 25)
        .map((s) => cleanStr(s, 140))
        .filter(Boolean)
    : [];
  const serviceList =
    clientServices.length > 0
      ? clientServices
      : serverCms.services
          .filter((s) => s.active !== false)
          .slice(0, 25)
          .map((s) => `${s.title.en} — ${s.description.en}`);

  const clientSlots = Array.isArray(clientSummary?.slots)
    ? clientSummary!.slots
        .slice(0, 25)
        .map((s) => cleanStr(s, 40))
        .filter(Boolean)
    : [];
  const slotList =
    clientSlots.length > 0
      ? clientSlots
      : serverCms.timeSlots
          .filter((s) => s.enabled !== false)
          .slice(0, 25)
          .map((s) => `${s.label} (${s.session})`);

  const consultFee = Number(serverCms.deskPortal?.consultationFee || 0);
  const homeVisitFee = Number(serverCms.deskPortal?.homeVisitSurcharge || 0);
  const currency = serverCms.deskPortal?.currencySymbol || '₹';

  return [
    `Clinic Name: ${brand}`,
    `Lead Specialist: ${specialist} (${credentials})`,
    `Clinic Bio: ${bio}`,
    `Working Hours & Timings: ${hours}`,
    `Clinic Address / Location: ${location}`,
    `Phone / Helpline: ${phone}`,
    `Available Appointment Slots: ${slotList.join(', ') || 'Morning and Evening sessions'}`,
    `Services Offered:\n- ${serviceList.join('\n- ')}`,
    consultFee > 0 ? `Standard Consultation Fee (approx): ${currency}${consultFee}` : '',
    homeVisitFee > 0
      ? `Home Visit Surcharge (approx): +${currency}${homeVisitFee} (where available)`
      : '',
    `Online Booking: Patients can book directly on this website in the "Book Appointment" section using Google Sign-In, pick their preferred date & time slot, note pain score (1-10) and post-fracture status, and instantly receive a digital appointment pass with QR code.`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function registerClinicAiRoutes(
  app: Express,
  opts: {
    requireDeskOrAdminToken: RequestHandler;
    readCmsConfig: () => ClinicCmsConfig;
  }
): void {
  const { requireDeskOrAdminToken, readCmsConfig } = opts;

  // -------------------------------------------------------------------------
  // 1. Public 24x7 Website AI Support Chatbot (Strictly PII-free clinic info)
  // -------------------------------------------------------------------------
  app.post('/api/ai/public/chat', async (req, res) => {
    const clientIp =
      (typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0].trim()
        : req.socket.remoteAddress) || 'unknown';
    if (!checkPublicRateLimit(clientIp)) {
      res.status(429).json({
        error: 'Too many messages sent quickly. Please wait a minute and ask again.',
      });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'AI chat support is currently unavailable. Please call the clinic helpline.',
      });
      return;
    }

    const body = (req.body || {}) as {
      lang?: unknown;
      messages?: unknown;
      clinicSummary?: Record<string, unknown>;
    };

    const langCode = body.lang === 'ta' ? 'Tamil' : body.lang === 'hi' ? 'Hindi' : 'English';
    const rawMessages = Array.isArray(body.messages) ? body.messages : [];
    const safeMessages = rawMessages
      .slice(-10)
      .map((m) => {
        const obj = m as { role?: unknown; text?: unknown };
        const role = obj.role === 'model' ? 'Assistant' : 'Patient';
        const text = cleanStr(obj.text, 750);
        return text ? `${role}: ${text}` : '';
      })
      .filter(Boolean);

    if (safeMessages.length === 0) {
      res.status(400).json({ error: 'Please type a question to ask our clinic assistant.' });
      return;
    }

    const clinicContext = buildPublicClinicContext(readCmsConfig(), body.clinicSummary);
    const systemInstruction = `You are the friendly, accurate 24x7 virtual front-desk support assistant for the physiotherapy clinic described below.

CLINIC FACTS (source of truth — never invent timings, addresses, phone numbers, or prices not listed):
${clinicContext}

RULES:
- Default response language: ${langCode}. However, if the patient writes their latest message in Tamil, Hindi, Tanglish, Hinglish, or English, reply warmly in the same language they used.
- Keep answers concise, warm, clear, and well-structured (2 to 5 short sentences or short bullets).
- Answer questions about clinic timings, services, orthopedic & post-fracture rehabilitation, specialist background, address, phone number, online booking steps, QR appointment passes, and what to bring for the first visit (e.g., X-rays, discharge summary, loose clothing).
- If asked about exact prices not listed or custom insurance claims, politely ask them to contact the clinic helpline.
- Never diagnose conditions, prescribe medications, or replace an in-person clinical evaluation. If someone describes red-flag emergency symptoms (chest pain, sudden numbness/weakness, loss of bladder/bowel control, severe new trauma), advise immediate emergency medical attention.
- When helpful, invite them to click "Book Appointment" on this website.`;

    const promptText = `Conversation:\n${safeMessages.join('\n')}\n\nRespond to the patient's latest message.`;

    try {
      const interaction = await ai.interactions.create({
        model: AI_MODEL,
        input: promptText,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const reply = interaction.output_text?.trim();
      if (!reply) {
        res.status(502).json({ error: 'Could not generate a reply. Please try again.' });
        return;
      }
      res.json({ reply });
    } catch (err) {
      sendAiError(res, err, 'Unable to reach our 24x7 AI assistant right now.');
    }
  });

  // -------------------------------------------------------------------------
  // 2. Clinic AI: Intake Shorthand -> Patient Registration Fields
  // -------------------------------------------------------------------------
  app.post('/api/ai/clinic/intake-assist', requireDeskOrAdminToken, async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Clinic AI is not configured. Check Gemini API key in Settings > Secrets.',
      });
      return;
    }

    const body = (req.body || {}) as {
      shorthand?: unknown;
      availableServices?: unknown;
    };
    const shorthand = cleanStr(body.shorthand, 2000);
    if (shorthand.length < 4) {
      res.status(400).json({ error: 'Enter a brief patient intake note to auto-fill.' });
      return;
    }
    const serviceHints = Array.isArray(body.availableServices)
      ? body.availableServices
          .slice(0, 30)
          .map((s) => cleanStr(s, 120))
          .filter(Boolean)
          .join(', ')
      : '';

    try {
      const interaction = await ai.interactions.create({
        model: AI_MODEL,
        input: `Extract structured orthopedic physiotherapy patient registration details from this front-desk intake shorthand.\nAvailable clinic disciplines (id: title): ${serviceHints}\n\nShorthand:\n${shorthand}`,
        system_instruction:
          'You assist physiotherapy clinic reception staff by structuring intake notes accurately. Leave fields empty strings if not mentioned. Do not invent phone numbers or names that are absent. Use a sensible clinical painScore (1-10) only if implied or explicitly stated.',
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              fullName: { type: 'string' },
              phone: { type: 'string' },
              age: { type: 'integer' },
              gender: { type: 'string', enum: ['Female', 'Male', 'Other', ''] },
              referredBy: { type: 'string' },
              primaryCondition: { type: 'string' },
              suggestedServiceId: { type: 'string' },
              painScore: { type: 'integer' },
              isPostFracture: { type: 'boolean' },
              medicalFlags: { type: 'string' },
              notes: { type: 'string' },
              recommendedPackage: {
                type: 'string',
                enum: ['Single Evaluation', '5-Session Rehab Pack', '10-Session Rehab Pack'],
              },
            },
            required: [
              'primaryCondition',
              'isPostFracture',
              'medicalFlags',
              'notes',
              'recommendedPackage',
            ],
          },
        },
      });

      const parsed = parseJsonSafe<Record<string, unknown>>(interaction.output_text);
      if (!parsed) {
        res.status(502).json({ error: 'AI returned an unexpected format. Please try again.' });
        return;
      }
      res.json({ result: parsed });
    } catch (err) {
      sendAiError(res, err, 'Unable to parse intake shorthand right now.');
    }
  });

  // -------------------------------------------------------------------------
  // 3. Clinic AI: Smart Fill Initial Assessment Form from Shorthand/Dictation
  // -------------------------------------------------------------------------
  app.post('/api/ai/clinic/initial-assessment', requireDeskOrAdminToken, async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Clinic AI is not configured. Check Gemini API key in Settings > Secrets.',
      });
      return;
    }

    const body = (req.body || {}) as {
      shorthand?: unknown;
      patientContext?: Record<string, unknown>;
    };
    const shorthand = cleanStr(body.shorthand, 3500);
    if (shorthand.length < 5) {
      res.status(400).json({ error: 'Describe the patient complaint or clinical findings first.' });
      return;
    }

    const ctx = body.patientContext || {};
    const contextLine = [
      cleanStr(ctx.age, 10) ? `Age: ${cleanStr(ctx.age, 10)}` : '',
      cleanStr(ctx.gender, 16) ? `Gender: ${cleanStr(ctx.gender, 16)}` : '',
      cleanStr(ctx.condition, 180) ? `Known Condition: ${cleanStr(ctx.condition, 180)}` : '',
      ctx.isPostFracture ? 'Post-Fracture Case: Yes' : '',
      cleanStr(ctx.medicalFlags, 220)
        ? `Medical Flags/Contraindications: ${cleanStr(ctx.medicalFlags, 220)}`
        : '',
      cleanStr(ctx.painScore, 10) ? `Baseline Pain: ${cleanStr(ctx.painScore, 10)}/10` : '',
    ]
      .filter(Boolean)
      .join(' | ');

    try {
      const interaction = await ai.interactions.create({
        model: AI_MODEL,
        input: `Draft a complete, clinically accurate Physiotherapy Initial Assessment JSON from the clinician's shorthand.\nPatient Context: ${contextLine || 'Not provided'}\n\nClinician Shorthand:\n${shorthand}`,
        system_instruction: `You are a clinical documentation copilot for a licensed orthopedic & post-fracture physiotherapist.
- Structure the clinician's notes into clear, concise, professional physiotherapy assessment language.
- Respect contraindications (e.g., avoid SWD/heating over metal implants, caution with osteoporosis/fractures).
- Suggest appropriate, realistic conservative physiotherapy management, treatment plan, course of treatment, and prognosis — clearly reflecting the clinician's findings.
- Only include palpation/local inspection flags that match the exact allowed labels if relevant.`,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              provisionalDiagnosis: { type: 'string' },
              chiefComplaints: { type: 'string' },
              traumaType: { type: 'string', enum: ['Traumatic', 'Non-Traumatic'] },
              pastMedicalSurgicalHistory: { type: 'string' },
              modeOfAmbulation: { type: 'string' },
              sleepDisturbance: { type: 'string', enum: ['Present', 'Absent'] },
              painHistory: {
                type: 'object',
                properties: {
                  site: { type: 'string' },
                  side: { type: 'string' },
                  onset: { type: 'string' },
                  duration: { type: 'string' },
                  type: { type: 'string' },
                  aggravatingFactors: { type: 'string' },
                  relievingFactors: { type: 'string' },
                  pattern: { type: 'string' },
                  intensity: { type: 'string' },
                  score: { type: 'integer' },
                },
              },
              observation: { type: 'string' },
              generalInspection: { type: 'string' },
              posture: { type: 'string' },
              attitudeOfLimb: { type: 'string' },
              breathingPattern: { type: 'string' },
              localInspectionFlags: {
                type: 'array',
                items: { type: 'string' },
              },
              localInspectionNotes: { type: 'string' },
              palpationFlags: {
                type: 'array',
                items: { type: 'string' },
              },
              palpationNotes: { type: 'string' },
              examination: {
                type: 'object',
                properties: {
                  movementExam: { type: 'string' },
                  musclePower: { type: 'string' },
                  muscleTone: { type: 'string' },
                  reflex: { type: 'string' },
                  functionalEvaluation: { type: 'string' },
                },
              },
              investigation: { type: 'string' },
              managementType: { type: 'string' },
              physiotherapyManagement: { type: 'string' },
              treatmentPlan: { type: 'string' },
              courseOfTreatment: { type: 'string' },
              prognosis: { type: 'string' },
            },
            required: [
              'provisionalDiagnosis',
              'chiefComplaints',
              'physiotherapyManagement',
              'treatmentPlan',
              'prognosis',
            ],
          },
        },
      });

      const parsed = parseJsonSafe<Record<string, unknown>>(interaction.output_text);
      if (!parsed) {
        res.status(502).json({ error: 'AI returned an unexpected assessment format. Try again.' });
        return;
      }
      res.json({ result: parsed });
    } catch (err) {
      sendAiError(res, err, 'Unable to generate Initial Assessment draft right now.');
    }
  });

  // -------------------------------------------------------------------------
  // 4. Clinic AI: SOAP Note + Goniometer ROM + Home Exercise Program Builder
  // -------------------------------------------------------------------------
  app.post('/api/ai/clinic/soap-note', requireDeskOrAdminToken, async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Clinic AI is not configured. Check Gemini API key in Settings > Secrets.',
      });
      return;
    }

    const body = (req.body || {}) as {
      shorthand?: unknown;
      patientContext?: Record<string, unknown>;
    };
    const shorthand = cleanStr(body.shorthand, 3000);
    if (shorthand.length < 4) {
      res.status(400).json({ error: 'Enter a quick session summary to generate the SOAP note.' });
      return;
    }

    const ctx = body.patientContext || {};
    const contextStr = [
      cleanStr(ctx.condition, 180) ? `Diagnosis: ${cleanStr(ctx.condition, 180)}` : '',
      ctx.isPostFracture ? 'Post-Fracture Rehab: Yes' : '',
      cleanStr(ctx.medicalFlags, 200) ? `Flags: ${cleanStr(ctx.medicalFlags, 200)}` : '',
      cleanStr(ctx.previousPain, 12) ? `Previous Pain: ${cleanStr(ctx.previousPain, 12)}/10` : '',
      cleanStr(ctx.lastNote, 400) ? `Previous SOAP Note: ${cleanStr(ctx.lastNote, 400)}` : '',
    ]
      .filter(Boolean)
      .join(' | ');

    try {
      const interaction = await ai.interactions.create({
        model: AI_MODEL,
        input: `Convert this physiotherapy session summary into a structured SOAP note with suggested ROM measurements (only if joint motion is relevant) and 2 to 4 safe Home Exercise Program (HEP) items.\nPatient Context: ${contextStr || 'None'}\n\nSession Summary:\n${shorthand}`,
        system_instruction:
          'You are a physiotherapy clinical documentation copilot. Write concise, medically accurate SOAP notes (Subjective, Objective, Assessment, Plan) and safe, clear home exercises with sets, reps, holdSec, frequency, and precaution. Set recommendedFollowUpDays between 1 and 14 based on stage.',
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              painScore: { type: 'integer' },
              subjective: { type: 'string' },
              objective: { type: 'string' },
              assessment: { type: 'string' },
              plan: { type: 'string' },
              recommendedFollowUpDays: { type: 'integer' },
              romMeasurements: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    joint: { type: 'string' },
                    motion: { type: 'string' },
                    measuredDeg: { type: 'integer' },
                    targetDeg: { type: 'integer' },
                  },
                  required: ['joint', 'motion', 'measuredDeg', 'targetDeg'],
                },
              },
              homeExercises: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    name: { type: 'string' },
                    sets: { type: 'integer' },
                    reps: { type: 'integer' },
                    holdSec: { type: 'integer' },
                    frequency: { type: 'string' },
                    precaution: { type: 'string' },
                  },
                  required: ['name', 'sets', 'reps', 'holdSec', 'frequency', 'precaution'],
                },
              },
            },
            required: ['painScore', 'subjective', 'objective', 'assessment', 'plan', 'homeExercises'],
          },
        },
      });

      const parsed = parseJsonSafe<Record<string, unknown>>(interaction.output_text);
      if (!parsed) {
        res.status(502).json({ error: 'AI returned an unexpected SOAP note format. Try again.' });
        return;
      }
      res.json({ result: parsed });
    } catch (err) {
      sendAiError(res, err, 'Unable to generate SOAP note right now.');
    }
  });

  // -------------------------------------------------------------------------
  // 5. Clinic AI: Claim Bill Clinical Justification Summary
  // -------------------------------------------------------------------------
  app.post('/api/ai/clinic/claim-summary', requireDeskOrAdminToken, async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Clinic AI is not configured. Check Gemini API key in Settings > Secrets.',
      });
      return;
    }

    const body = (req.body || {}) as {
      diagnosis?: unknown;
      totalSessions?: unknown;
      claimType?: unknown;
      fromDate?: unknown;
      toDate?: unknown;
      modalities?: unknown;
      notesSummary?: unknown;
    };

    const diagnosis = cleanStr(body.diagnosis, 300) || 'Orthopedic physiotherapy rehabilitation';
    const sessions = Math.max(1, Math.min(200, Math.round(Number(body.totalSessions) || 1)));
    const claimType = cleanStr(body.claimType, 80) || 'Health Insurance / Mediclaim';
    const dateRange = `${cleanStr(body.fromDate, 20)} to ${cleanStr(body.toDate, 20)}`;
    const modalities = cleanStr(body.modalities, 500);
    const notesSummary = cleanStr(body.notesSummary, 800);

    try {
      const interaction = await ai.interactions.create({
        model: AI_MODEL,
        input: `Write one crisp, formal clinical justification paragraph (2-3 sentences, max 420 characters) suitable for an official physiotherapy insurance reimbursement claim bill.\nClaim Type: ${claimType}\nDiagnosis: ${diagnosis}\nTreatment Period: ${dateRange}\nTotal Sessions: ${sessions}\nModalities/Items: ${modalities || 'Standard physiotherapy care'}\nProgress Notes: ${notesSummary || 'Consistent functional improvement'}`,
        system_instruction:
          'You write concise, factual, audit-ready physiotherapy reimbursement summary notes. Do not fabricate lab values or surgical procedures not provided. Return plain text only with no quotes or markdown.',
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const summary = interaction.output_text?.trim();
      if (!summary) {
        res.status(502).json({ error: 'Could not draft claim summary.' });
        return;
      }
      res.json({ summary });
    } catch (err) {
      sendAiError(res, err, 'Unable to draft claim summary right now.');
    }
  });

  // -------------------------------------------------------------------------
  // 6. Clinic AI: Advanced Patient Progress Insight & Clinical Summary
  // -------------------------------------------------------------------------
  app.post('/api/ai/clinic/patient-insight', requireDeskOrAdminToken, async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Clinic AI is not configured. Check Gemini API key in Settings > Secrets.',
      });
      return;
    }

    const body = (req.body || {}) as {
      patientSummary?: unknown;
      question?: unknown;
    };
    const patientSummary = cleanStr(body.patientSummary, 4000);
    const question = cleanStr(body.question, 600);
    if (patientSummary.length < 10) {
      res.status(400).json({ error: 'Select a patient with details first.' });
      return;
    }

    try {
      const interaction = await ai.interactions.create({
        model: AI_MODEL,
        input: `Patient Chart Digest:\n${patientSummary}\n\nClinician Request: ${
          question ||
          'Provide a structured clinical progress summary, recovery trajectory, red-flag/safety reminders, and recommended next-session priorities.'
        }`,
        system_instruction:
          'You are a clinical physiotherapy decision-support copilot for the licensed treating doctor. Organize your reply with concise markdown bullet points covering: Recovery Trend, Key Clinical Highlights, Safety/Contraindication Watchlist, and Recommended Next Steps. Never replace clinician judgement.',
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const insight = interaction.output_text?.trim();
      if (!insight) {
        res.status(502).json({ error: 'Could not generate clinical insight.' });
        return;
      }
      res.json({ insight });
    } catch (err) {
      sendAiError(res, err, 'Unable to analyze patient chart right now.');
    }
  });

  // -------------------------------------------------------------------------
  // 7. Clinic AI: Patient WhatsApp Message & Home Exercise Handout Generator
  // -------------------------------------------------------------------------
  app.post('/api/ai/clinic/whatsapp-draft', requireDeskOrAdminToken, async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Clinic AI is not configured. Check Gemini API key in Settings > Secrets.',
      });
      return;
    }

    const body = (req.body || {}) as {
      purpose?: unknown;
      lang?: unknown;
      clinicName?: unknown;
      clinicPhone?: unknown;
      patientName?: unknown;
      details?: unknown;
    };

    const purpose = cleanStr(body.purpose, 80) || 'Follow-Up Reminder';
    const lang = body.lang === 'ta' ? 'Tamil' : body.lang === 'hi' ? 'Hindi' : 'English';
    const clinicName = cleanStr(body.clinicName, 140) || readCmsConfig().clinicProfile.brandName.en;
    const clinicPhone = cleanStr(body.clinicPhone, 40) || readCmsConfig().clinicProfile.phoneValue;
    const patientName = cleanStr(body.patientName, 100) || 'Patient';
    const details = cleanStr(body.details, 1800);

    try {
      const interaction = await ai.interactions.create({
        model: AI_MODEL,
        input: `Write a warm, concise WhatsApp message from the clinic in ${lang}.\nClinic: ${clinicName}\nHelpline: ${clinicPhone}\nPatient: ${patientName}\nPurpose: ${purpose}\nDetails: ${details || 'Standard polite follow-up'}`,
        system_instruction:
          'Write ready-to-send WhatsApp messages using clean plain text (no markdown tables or code blocks). Use gentle formatting with short line breaks. Avoid robotic phrasing and keep it respectful and reassuring.',
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const message = interaction.output_text?.trim();
      if (!message) {
        res.status(502).json({ error: 'Could not draft WhatsApp message.' });
        return;
      }
      res.json({ message });
    } catch (err) {
      sendAiError(res, err, 'Unable to draft message right now.');
    }
  });

  // -------------------------------------------------------------------------
  // 8. Clinic AI: Rehab Exercise Handout & Modality Safety Protocol Assistant
  // -------------------------------------------------------------------------
  app.post('/api/ai/clinic/exercise-handout', requireDeskOrAdminToken, async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Clinic AI is not configured. Check Gemini API key in Settings > Secrets.',
      });
      return;
    }

    const body = (req.body || {}) as {
      mode?: unknown;
      condition?: unknown;
      painScore?: unknown;
      isPostFracture?: unknown;
      medicalFlags?: unknown;
      lang?: unknown;
    };

    const mode = body.mode === 'safety_check' ? 'safety_check' : 'handout';
    const condition = cleanStr(body.condition, 400);
    if (condition.length < 3) {
      res.status(400).json({ error: 'Enter a condition or clinical query first.' });
      return;
    }
    const painScore = Math.max(1, Math.min(10, Math.round(Number(body.painScore) || 5)));
    const isPostFracture = Boolean(body.isPostFracture);
    const medicalFlags = cleanStr(body.medicalFlags, 300);
    const lang = body.lang === 'ta' ? 'Tamil' : body.lang === 'hi' ? 'Hindi' : 'English';

    const prompt =
      mode === 'safety_check'
        ? `Provide a Physiotherapy Modality & Protocol Safety Checklist in ${lang} for:\nCondition: ${condition}\nPain Score: ${painScore}/10\nPost-Fracture/Implant Status: ${isPostFracture ? 'Yes' : 'Not specified'}\nMedical Flags / Contraindications: ${medicalFlags || 'None reported'}`
        : `Create a patient-friendly Home Exercise Program (HEP) handout in ${lang} for:\nCondition: ${condition}\nPain Score: ${painScore}/10\nPost-Fracture: ${isPostFracture ? 'Yes — prioritize gentle pain-free bone healing precautions' : 'No'}\nPrecautions/Medical Flags: ${medicalFlags || 'None reported'}\nInclude 4-5 safe exercises with sets, reps, hold, frequency, and clear "Stop Immediately If" warning signs.`;

    try {
      const interaction = await ai.interactions.create({
        model: AI_MODEL,
        input: prompt,
        system_instruction:
          'You are an experienced orthopedic physiotherapy educator. Provide practical, conservative, clearly structured guidance suitable for review by a licensed physiotherapist before giving to a patient. Never prescribe medication.',
        generation_config: { thinking_level: 'low' },
        store: false,
      });

      const content = interaction.output_text?.trim();
      if (!content) {
        res.status(502).json({ error: 'Could not generate clinical guidance.' });
        return;
      }
      res.json({ content });
    } catch (err) {
      sendAiError(res, err, 'Unable to generate guidance right now.');
    }
  });

  // -------------------------------------------------------------------------
  // 9. Admin AI: Full Step-by-Step Nalam Video Course Generator
  // -------------------------------------------------------------------------
  app.post('/api/ai/clinic/nalam-course-generate', requireDeskOrAdminToken, async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Course AI is not configured. Check your Gemini API key in Settings > Secrets.',
      });
      return;
    }

    const body = (req.body || {}) as {
      content?: unknown;
      courseTitle?: unknown;
      category?: unknown;
      level?: unknown;
      weeks?: unknown;
      lessonCount?: unknown;
      courseType?: unknown;
      exerciseFocus?: unknown;
      includeTamilHindi?: unknown;
      includeQuiz?: unknown;
    };

    const content = cleanStr(body.content, 6000);
    if (content.length < 6) {
      res.status(400).json({
        error: 'Enter treatment, condition, or health topic details to generate a course.',
      });
      return;
    }

    const requestedTitle = cleanStr(body.courseTitle, 140);
    const requestedCategory = cleanStr(body.category, 60);
    const requestedLevel =
      body.level === 'Intermediate' || body.level === 'Guided Rehab' ? body.level : 'Beginner';
    const requestedWeeks = Math.max(1, Math.min(24, Math.round(Number(body.weeks) || 4)));
    const requestedLessons = Math.max(2, Math.min(8, Math.round(Number(body.lessonCount) || 5)));
    const requestedType =
      body.courseType === 'guide' || body.courseType === 'hybrid' ? body.courseType : 'video';
    const includeTamilHindi = body.includeTamilHindi !== false;
    const includeQuiz = body.includeQuiz !== false;
    const focusList = Array.isArray(body.exerciseFocus)
      ? body.exerciseFocus
          .slice(0, 12)
          .map((x) => cleanStr(x, 40))
          .filter(Boolean)
      : [];

    const systemInstruction = `You are a senior orthopedic & rehabilitation physiotherapist and educational video course designer.
Turn the user's treatment, health, or exercise content into a safe, practical, step-by-step guided physiotherapy VIDEO COURSE.

RULES:
- Produce clinically sound, conservative, progressive rehab exercises matching the requested content and level (${requestedLevel}).
- Do not prescribe medications or fabricate surgical diagnoses. Include clear red-flag safety precautions.
- Every lesson must feel like a real guided exercise video session:
  * Clear title & short summary
  * exerciseType (e.g. Flexibility, Mobility, Strength, Endurance, Balance, Proprioception, Open Chain, Closed Chain, Core Stability, Breathing)
  * setsReps (e.g. "3 sets × 10 reps · Hold 5 sec")
  * equipment (e.g. "Towel / Chair / Wall / None")
  * 4 to 6 numbered step-by-step exercise instructions (setup, movement execution, breathing, controlled return, posture cue)
  * keyTip (one concise physiotherapist coaching cue)
  * precaution (specific safety rule / stop cue)
  * voiceoverScript (natural 2–4 sentence spoken script for recording or text-to-speech video guidance)
  * videoStoryboard (3–4 short shot-by-shot visual/camera demonstration cues for shooting the lesson video)
- ${includeTamilHindi ? 'Provide accurate, natural Tamil (ta) and Hindi (hi) translations for the course title, subtitle, and each lesson title & summary.' : 'Leave ta and hi strings as copies of en or concise empty strings.'}
- ${includeQuiz ? 'Include 3 practical multiple-choice self-check quiz questions with 4 options each, correctIndex (0-3), and a short explanation.' : 'Return an empty quiz array.'}`;

    const prompt = `Build a complete ${requestedWeeks}-week Nalam ${requestedType === 'video' ? 'Video Course' : requestedType === 'hybrid' ? 'Hybrid Video + Guide Course' : 'Guided Course'} with exactly ${requestedLessons} progressive lessons.
${requestedTitle ? `Preferred Course Title: ${requestedTitle}` : ''}
${requestedCategory ? `Category: ${requestedCategory}` : ''}
${focusList.length > 0 ? `Exercise Focus Types to Weave In: ${focusList.join(', ')}` : ''}

SOURCE TREATMENT / HEALTH CONTENT:
${content}`;

    try {
      const interaction = await ai.interactions.create({
        model: AI_MODEL,
        input: prompt,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: {
                type: 'object',
                properties: {
                  en: { type: 'string' },
                  ta: { type: 'string' },
                  hi: { type: 'string' },
                },
                required: ['en'],
              },
              subtitle: {
                type: 'object',
                properties: {
                  en: { type: 'string' },
                  ta: { type: 'string' },
                  hi: { type: 'string' },
                },
                required: ['en'],
              },
              category: { type: 'string' },
              targetCondition: { type: 'string' },
              equipmentNeeded: { type: 'string' },
              outcomes: { type: 'array', items: { type: 'string' } },
              precautions: { type: 'array', items: { type: 'string' } },
              lessons: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: {
                      type: 'object',
                      properties: {
                        en: { type: 'string' },
                        ta: { type: 'string' },
                        hi: { type: 'string' },
                      },
                      required: ['en'],
                    },
                    durationMin: { type: 'integer' },
                    exerciseType: { type: 'string' },
                    setsReps: { type: 'string' },
                    equipment: { type: 'string' },
                    summary: {
                      type: 'object',
                      properties: {
                        en: { type: 'string' },
                        ta: { type: 'string' },
                        hi: { type: 'string' },
                      },
                      required: ['en'],
                    },
                    steps: { type: 'array', items: { type: 'string' } },
                    keyTip: { type: 'string' },
                    precaution: { type: 'string' },
                    voiceoverScript: { type: 'string' },
                    videoStoryboard: { type: 'array', items: { type: 'string' } },
                  },
                  required: ['title', 'durationMin', 'summary', 'steps', 'keyTip', 'voiceoverScript'],
                },
              },
              quiz: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    question: { type: 'string' },
                    options: { type: 'array', items: { type: 'string' } },
                    correctIndex: { type: 'integer' },
                    explanation: { type: 'string' },
                  },
                  required: ['question', 'options', 'correctIndex'],
                },
              },
            },
            required: ['title', 'subtitle', 'category', 'outcomes', 'lessons'],
          },
        },
      });

      const parsed = parseJsonSafe<Record<string, unknown>>(interaction.output_text);
      if (!parsed) {
        res.status(502).json({ error: 'AI returned an unexpected course format. Please try again.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const baseStamp = Date.now();
      const rawTitle = (parsed.title || {}) as Record<string, unknown>;
      const rawSub = (parsed.subtitle || {}) as Record<string, unknown>;
      const enTitle = cleanStr(rawTitle.en, 160) || requestedTitle || 'Guided Physiotherapy Video Course';
      const enSub =
        cleanStr(rawSub.en, 320) ||
        'Step-by-step guided exercise recovery program designed for safe home practice.';

      const rawLessons = Array.isArray(parsed.lessons) ? parsed.lessons.slice(0, 10) : [];
      const lessons = rawLessons.map((item, idx) => {
        const l = (item || {}) as Record<string, unknown>;
        const lt = (l.title || {}) as Record<string, unknown>;
        const ls = (l.summary || {}) as Record<string, unknown>;
        const lEnTitle = cleanStr(lt.en, 140) || `Lesson ${idx + 1}`;
        const lEnSum = cleanStr(ls.en, 360);
        return {
          id: `lesson-${baseStamp}-${idx + 1}`,
          title: {
            en: lEnTitle,
            ta: cleanStr(lt.ta, 180) || lEnTitle,
            hi: cleanStr(lt.hi, 180) || lEnTitle,
          },
          durationMin: Math.max(3, Math.min(60, Math.round(Number(l.durationMin) || 10))),
          exerciseType: cleanStr(l.exerciseType, 60) || 'Guided Exercise',
          setsReps: cleanStr(l.setsReps, 100) || '2–3 sets × 10 reps',
          equipment: cleanStr(l.equipment, 100) || 'None',
          summary: {
            en: lEnSum,
            ta: cleanStr(ls.ta, 420) || lEnSum,
            hi: cleanStr(ls.hi, 420) || lEnSum,
          },
          steps: Array.isArray(l.steps)
            ? l.steps
                .slice(0, 8)
                .map((s) => cleanStr(s, 260))
                .filter(Boolean)
            : [],
          keyTip: cleanStr(l.keyTip, 220),
          precaution: cleanStr(l.precaution, 220),
          voiceoverScript: cleanStr(l.voiceoverScript, 1200),
          videoStoryboard: Array.isArray(l.videoStoryboard)
            ? l.videoStoryboard
                .slice(0, 6)
                .map((s) => cleanStr(s, 220))
                .filter(Boolean)
            : [],
        };
      });

      const rawQuiz = Array.isArray(parsed.quiz) ? parsed.quiz.slice(0, 6) : [];
      const quiz = includeQuiz
        ? rawQuiz
            .map((qItem, qi) => {
              const q = (qItem || {}) as Record<string, unknown>;
              const options = Array.isArray(q.options)
                ? q.options
                    .slice(0, 4)
                    .map((o) => cleanStr(o, 160))
                    .filter(Boolean)
                : [];
              const question = cleanStr(q.question, 260);
              if (!question || options.length < 2) return null;
              const ci = Math.max(0, Math.min(options.length - 1, Math.round(Number(q.correctIndex) || 0)));
              return {
                id: `quiz-${baseStamp}-${qi + 1}`,
                question,
                options,
                correctIndex: ci,
                explanation: cleanStr(q.explanation, 260),
              };
            })
            .filter((x): x is NonNullable<typeof x> => Boolean(x))
        : [];

      const clinicName = readCmsConfig().clinicProfile.specialistName.en || 'Clinic Specialist';

      const course = {
        id: `nalam-ai-${baseStamp}`,
        title: {
          en: enTitle,
          ta: cleanStr(rawTitle.ta, 200) || enTitle,
          hi: cleanStr(rawTitle.hi, 200) || enTitle,
        },
        subtitle: {
          en: enSub,
          ta: cleanStr(rawSub.ta, 400) || enSub,
          hi: cleanStr(rawSub.hi, 400) || enSub,
        },
        category: requestedCategory || cleanStr(parsed.category, 60) || 'Guided Rehab',
        level: requestedLevel,
        weeks: requestedWeeks,
        enabled: true,
        courseType: requestedType,
        targetCondition: cleanStr(parsed.targetCondition, 160),
        instructorName: clinicName,
        equipmentNeeded: cleanStr(parsed.equipmentNeeded, 180) || 'Mat, chair, towel',
        outcomes: Array.isArray(parsed.outcomes)
          ? parsed.outcomes
              .slice(0, 6)
              .map((o) => cleanStr(o, 220))
              .filter(Boolean)
          : ['Improve mobility and strength safely'],
        precautions: Array.isArray(parsed.precautions)
          ? parsed.precautions
              .slice(0, 6)
              .map((p) => cleanStr(p, 240))
              .filter(Boolean)
          : ['Stop immediately if sharp pain, dizziness, or numbness occurs.'],
        lessons,
        quiz,
        aiGenerated: true,
        updatedAt: nowIso,
      };

      res.json({ course });
    } catch (err) {
      sendAiError(res, err, 'Unable to generate Nalam Video Course right now.');
    }
  });

  // -------------------------------------------------------------------------
  // 10. Admin AI: Enhance Single Lesson (Steps / Video Script / Translate / Quiz)
  // -------------------------------------------------------------------------
  app.post('/api/ai/clinic/nalam-lesson-enhance', requireDeskOrAdminToken, async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Course AI is not configured. Check your Gemini API key in Settings > Secrets.',
      });
      return;
    }

    const body = (req.body || {}) as {
      mode?: unknown;
      courseTitle?: unknown;
      targetCondition?: unknown;
      lessonTitle?: unknown;
      lessonSummary?: unknown;
      lessonsDigest?: unknown;
    };

    const mode =
      body.mode === 'video_script' || body.mode === 'translate' || body.mode === 'quiz'
        ? body.mode
        : 'steps';
    const courseTitle = cleanStr(body.courseTitle, 160) || 'Physiotherapy Course';
    const targetCondition = cleanStr(body.targetCondition, 200);
    const lessonTitle = cleanStr(body.lessonTitle, 160);
    const lessonSummary = cleanStr(body.lessonSummary, 400);
    const lessonsDigest = cleanStr(body.lessonsDigest, 2500);

    try {
      if (mode === 'quiz') {
        const interaction = await ai.interactions.create({
          model: AI_MODEL,
          input: `Create 3 practical, patient-friendly multiple-choice self-check quiz questions for this physiotherapy course:\nCourse: ${courseTitle}\nCondition: ${targetCondition || 'General Rehab'}\nLessons:\n${lessonsDigest || lessonTitle}`,
          system_instruction:
            'Write clear, safe educational MCQ questions with exactly 4 options each, correctIndex (0-3), and a brief explanation reinforcing safe exercise habits.',
          generation_config: { thinking_level: 'low' },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                quiz: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      question: { type: 'string' },
                      options: { type: 'array', items: { type: 'string' } },
                      correctIndex: { type: 'integer' },
                      explanation: { type: 'string' },
                    },
                    required: ['question', 'options', 'correctIndex'],
                  },
                },
              },
              required: ['quiz'],
            },
          },
        });
        const parsed = parseJsonSafe<{ quiz?: unknown[] }>(interaction.output_text);
        if (!parsed || !Array.isArray(parsed.quiz)) {
          res.status(502).json({ error: 'Could not generate quiz questions.' });
          return;
        }
        const stamp = Date.now();
        const quiz = parsed.quiz
          .slice(0, 5)
          .map((item, i) => {
            const q = (item || {}) as Record<string, unknown>;
            const options = Array.isArray(q.options)
              ? q.options
                  .slice(0, 4)
                  .map((o) => cleanStr(o, 160))
                  .filter(Boolean)
              : [];
            const question = cleanStr(q.question, 260);
            if (!question || options.length < 2) return null;
            return {
              id: `quiz-${stamp}-${i + 1}`,
              question,
              options,
              correctIndex: Math.max(0, Math.min(options.length - 1, Math.round(Number(q.correctIndex) || 0))),
              explanation: cleanStr(q.explanation, 260),
            };
          })
          .filter(Boolean);
        res.json({ quiz });
        return;
      }

      if (mode === 'translate') {
        const interaction = await ai.interactions.create({
          model: AI_MODEL,
          input: `Translate this physiotherapy lesson naturally into Tamil (ta) and Hindi (hi) for patients:\nTitle: ${lessonTitle}\nSummary: ${lessonSummary}`,
          system_instruction:
            'Provide warm, clear, accurate patient-friendly Tamil and Hindi translations. Keep exercise terms easy to understand.',
          generation_config: { thinking_level: 'low' },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                titleTa: { type: 'string' },
                titleHi: { type: 'string' },
                summaryTa: { type: 'string' },
                summaryHi: { type: 'string' },
              },
              required: ['titleTa', 'titleHi', 'summaryTa', 'summaryHi'],
            },
          },
        });
        const parsed = parseJsonSafe<Record<string, unknown>>(interaction.output_text);
        if (!parsed) {
          res.status(502).json({ error: 'Could not translate lesson.' });
          return;
        }
        res.json({ result: parsed });
        return;
      }

      if (mode === 'video_script') {
        const interaction = await ai.interactions.create({
          model: AI_MODEL,
          input: `Create a warm, clear coaching video voiceover script (3-5 spoken sentences) and 4 shot-by-shot camera/visual storyboard cues for filming this exercise lesson:\nCourse: ${courseTitle}\nCondition: ${targetCondition || 'General Rehab'}\nLesson: ${lessonTitle}\nSummary: ${lessonSummary}`,
          system_instruction:
            'You are a physiotherapy video producer. Write spoken narration ready for recording or voice playback plus concise practical camera cues (angle, starting pose, slow motion rep, breathing cue).',
          generation_config: { thinking_level: 'low' },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                voiceoverScript: { type: 'string' },
                videoStoryboard: { type: 'array', items: { type: 'string' } },
              },
              required: ['voiceoverScript', 'videoStoryboard'],
            },
          },
        });
        const parsed = parseJsonSafe<Record<string, unknown>>(interaction.output_text);
        if (!parsed) {
          res.status(502).json({ error: 'Could not generate video script.' });
          return;
        }
        res.json({ result: parsed });
        return;
      }

      // Default: mode === 'steps'
      const interaction = await ai.interactions.create({
        model: AI_MODEL,
        input: `Expand this physiotherapy lesson into exact step-by-step guided exercise instructions:\nCourse: ${courseTitle}\nCondition: ${targetCondition || 'General Rehab'}\nLesson: ${lessonTitle}\nSummary: ${lessonSummary}`,
        system_instruction:
          'Provide 5 clear numbered execution steps (setup, start pose, movement, breathing/hold, safe return), exerciseType, setsReps, equipment, keyTip, and precaution.',
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              exerciseType: { type: 'string' },
              setsReps: { type: 'string' },
              equipment: { type: 'string' },
              steps: { type: 'array', items: { type: 'string' } },
              keyTip: { type: 'string' },
              precaution: { type: 'string' },
            },
            required: ['steps', 'setsReps', 'keyTip', 'precaution'],
          },
        },
      });
      const parsed = parseJsonSafe<Record<string, unknown>>(interaction.output_text);
      if (!parsed) {
        res.status(502).json({ error: 'Could not generate step-by-step exercise instructions.' });
        return;
      }
      res.json({ result: parsed });
    } catch (err) {
      sendAiError(res, err, 'Unable to enhance lesson with AI right now.');
    }
  });

  // -------------------------------------------------------------------------
  // 11. Clinic AI: Final Discharge Summary & Treatment Clearance Analysis
  // -------------------------------------------------------------------------
  app.post('/api/ai/clinic/final-discharge-summary', requireDeskOrAdminToken, async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Clinic AI is not configured. Check your Gemini API key in Settings > Secrets.',
      });
      return;
    }

    const body = (req.body || {}) as {
      patientDigest?: unknown;
      includeTamil?: unknown;
    };

    const patientDigest = cleanStr(body.patientDigest, 9000);
    if (!patientDigest || patientDigest.length < 12) {
      res.status(400).json({ error: 'Patient treatment details are required for AI analysis.' });
      return;
    }
    const includeTamil = body.includeTamil !== false;

    try {
      const interaction = await ai.interactions.create({
        model: AI_MODEL,
        input: `Analyse this complete physiotherapy patient case record and produce a structured Final Summary & Treatment Clearance Report with two tailored outputs (one formal clinical Doctor Copy and one warm, clear Patient Copy${includeTamil ? ' plus a concise Tamil summary for the patient' : ''}):\n\n${patientDigest}`,
        system_instruction:
          'You are a senior clinical physiotherapist writing an evidence-based Final Discharge & Treatment Clearance Summary. Base every claim strictly on the supplied patient data—never invent exam values or dates. Choose dischargeStatus strictly from: "Cleared — Treatment Completed", "Improved — Maintenance Care", or "Ongoing Follow-Up Advised". Write executiveSummary for the doctor/insurance record (concise, formal, objective), patientFriendlySummary in warm plain English, painAndRomProgress summarizing measurable changes, treatmentOutcome summarizing overall recovery, functionalStatus summarizing daily mobility/independence, homeMaintenanceAdvice (4-6 actionable bullets), precautions (3-4 red-flag/safety bullets), followUpRecommendations (1-2 practical sentences), and patientSummaryTa (warm natural Tamil summary of recovery & home advice when requested).',
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              dischargeStatus: { type: 'string' },
              executiveSummary: { type: 'string' },
              treatmentOutcome: { type: 'string' },
              painAndRomProgress: { type: 'string' },
              functionalStatus: { type: 'string' },
              patientFriendlySummary: { type: 'string' },
              patientSummaryTa: { type: 'string' },
              homeMaintenanceAdvice: { type: 'array', items: { type: 'string' } },
              precautions: { type: 'array', items: { type: 'string' } },
              followUpRecommendations: { type: 'string' },
            },
            required: [
              'dischargeStatus',
              'executiveSummary',
              'treatmentOutcome',
              'painAndRomProgress',
              'functionalStatus',
              'patientFriendlySummary',
              'homeMaintenanceAdvice',
              'precautions',
              'followUpRecommendations',
            ],
          },
        },
      });

      const parsed = parseJsonSafe<Record<string, unknown>>(interaction.output_text);
      if (!parsed) {
        res.status(502).json({ error: 'Could not generate structured discharge summary.' });
        return;
      }

      const rawStatus = cleanStr(parsed.dischargeStatus, 80);
      const dischargeStatus =
        rawStatus === 'Improved — Maintenance Care' || rawStatus === 'Ongoing Follow-Up Advised'
          ? rawStatus
          : 'Cleared — Treatment Completed';

      const result = {
        dischargeStatus,
        executiveSummary: cleanStr(parsed.executiveSummary, 1600),
        treatmentOutcome: cleanStr(parsed.treatmentOutcome, 800),
        painAndRomProgress: cleanStr(parsed.painAndRomProgress, 900),
        functionalStatus: cleanStr(parsed.functionalStatus, 800),
        patientFriendlySummary: cleanStr(parsed.patientFriendlySummary, 1400),
        patientSummaryTa: includeTamil ? cleanStr(parsed.patientSummaryTa, 1400) : '',
        homeMaintenanceAdvice: Array.isArray(parsed.homeMaintenanceAdvice)
          ? parsed.homeMaintenanceAdvice
              .slice(0, 8)
              .map((s) => cleanStr(s, 260))
              .filter(Boolean)
          : [],
        precautions: Array.isArray(parsed.precautions)
          ? parsed.precautions
              .slice(0, 6)
              .map((s) => cleanStr(s, 260))
              .filter(Boolean)
          : [],
        followUpRecommendations: cleanStr(parsed.followUpRecommendations, 600),
      };

      res.json({ result });
    } catch (err) {
      sendAiError(res, err, 'Unable to analyse treatment summary with AI right now.');
    }
  });
}
