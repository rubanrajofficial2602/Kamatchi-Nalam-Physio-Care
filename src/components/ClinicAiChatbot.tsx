import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarCheck,
  Clock,
  Loader2,
  MessageCircleHeart,
  Phone,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import type { ClinicCmsConfig } from '../data/defaultCmsConfig';
import type { Language } from '../data/clinicData';
import { askPublicClinicChat } from '../lib/clinicAiClient';

interface ClinicAiChatbotProps {
  cms: ClinicCmsConfig;
  lang: Language;
  onBookClick: () => void;
}

interface ChatMsg {
  role: 'user' | 'model';
  text: string;
}

const UI_COPY: Record<
  Language,
  {
    badge: string;
    title: string;
    subtitle: string;
    placeholder: string;
    greeting: (brand: string) => string;
    bookCta: string;
    disclaimer: string;
    quickPrompts: string[];
    launcher: string;
  }
> = {
  en: {
    badge: '24×7 AI Support',
    title: 'Clinic Help Desk',
    subtitle: 'Timings, treatments, location & booking help',
    placeholder: 'Ask about timings, fees, services, location...',
    greeting: (brand) =>
      `Hello! Welcome to ${brand}. I am your 24×7 virtual clinic assistant. Ask me about clinic timings, specialist details, treatments, address, or how to book an appointment.`,
    bookCta: 'Book Appointment',
    disclaimer: 'For general clinic info & guidance only — not a medical diagnosis.',
    quickPrompts: [
      'What are your clinic timings?',
      'What treatments do you offer?',
      'How do I book an appointment?',
      'Where is the clinic located?',
    ],
    launcher: '24×7 AI Help',
  },
  ta: {
    badge: '24×7 AI உதவி',
    title: 'மருத்துவமனை உதவி மையம்',
    subtitle: 'நேரம், சிகிச்சைகள், முகவரி & முன்பதிவு',
    placeholder: 'நேரம், சிகிச்சை, முகவரி பற்றி கேளுங்கள்...',
    greeting: (brand) =>
      `வணக்கம்! ${brand}-க்கு வரவேற்கிறோம். நேரம், மருத்துவர் விவரம், சிகிச்சைகள், முகவரி அல்லது முன்பதிவு குறித்து எப்போது வேண்டுமானாலும் கேட்கலாம்.`,
    bookCta: 'முன்பதிவு செய்',
    disclaimer: 'பொதுவான கிளினிக் தகவலுக்காக மட்டுமே — மருத்துவ பரிசோதனைக்கு மாற்றல்ல.',
    quickPrompts: [
      'கிளினிக் நேரம் என்ன?',
      'என்ன சிகிச்சைகள் உள்ளன?',
      'அப்பாயின்ட்மென்ட் எப்படி முன்பதிவு செய்வது?',
      'கிளினிக் முகவரி எங்கே?',
    ],
    launcher: '24×7 உதவி',
  },
  hi: {
    badge: '24×7 AI सहायता',
    title: 'क्लिनिक हेल्प डेस्क',
    subtitle: 'समय, उपचार, पता और बुकिंग जानकारी',
    placeholder: 'समय, सेवाएं, पता या बुकिंग के बारे में पूछें...',
    greeting: (brand) =>
      `नमस्ते! ${brand} में आपका स्वागत है। आप मुझसे क्लिनिक के समय, विशेषज्ञ, उपचार, पते या अपॉइंटमेंट बुकिंग के बारे में पूछ सकते हैं।`,
    bookCta: 'अपॉइंटमेंट बुक करें',
    disclaimer: 'यह केवल सामान्य क्लिनिक जानकारी के लिए है, चिकित्सकीय निदान नहीं।',
    quickPrompts: [
      'क्लिनिक का समय क्या है?',
      'कौन-कौन सी सेवाएं उपलब्ध हैं?',
      'अपॉइंटमेंट कैसे बुक करें?',
      'क्लिनिक का पता क्या है?',
    ],
    launcher: '24×7 AI मदद',
  },
};

export const ClinicAiChatbot: React.FC<ClinicAiChatbotProps> = ({
  cms,
  lang,
  onBookClick,
}) => {
  const copy = UI_COPY[lang] || UI_COPY.en;
  const brandName = cms.clinicProfile.brandName[lang] || cms.clinicProfile.brandName.en;
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>(() => [
    { role: 'model', text: copy.greeting(brandName) },
  ]);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMessages((prev) => {
      if (prev.length === 1 && prev[0].role === 'model') {
        return [{ role: 'model', text: copy.greeting(brandName) }];
      }
      return prev;
    });
  }, [lang, brandName, copy]);

  useEffect(() => {
    if (open) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, open, busy]);

  const clinicSummary = useMemo(
    () => ({
      brandName,
      specialistName: cms.clinicProfile.specialistName[lang] || cms.clinicProfile.specialistName.en,
      credentials:
        cms.clinicProfile.specialistCredentials[lang] ||
        cms.clinicProfile.specialistCredentials.en,
      hours: cms.clinicProfile.hoursValue[lang] || cms.clinicProfile.hoursValue.en,
      location: cms.clinicProfile.locationValue[lang] || cms.clinicProfile.locationValue.en,
      phone: cms.clinicProfile.phoneValue,
      bio: cms.clinicProfile.specialistBio[lang] || cms.clinicProfile.specialistBio.en,
      services: (cms.services || [])
        .filter((s) => s.active !== false)
        .map((s) => `${s.title[lang] || s.title.en}: ${s.description[lang] || s.description.en}`),
      slots: (cms.timeSlots || [])
        .filter((s) => s.enabled !== false)
        .map((s) => s.label),
    }),
    [cms, lang, brandName]
  );

  const sendMessage = async (textRaw: string) => {
    const text = textRaw.trim();
    if (!text || busy) return;
    setError(null);
    setInput('');
    const nextHistory: ChatMsg[] = [...messages, { role: 'user', text }];
    setMessages(nextHistory);
    setBusy(true);
    try {
      const reply = await askPublicClinicChat({
        lang,
        messages: nextHistory.slice(-12),
        clinicSummary,
      });
      setMessages((prev) => [...prev, { role: 'model', text: reply }]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to reach clinic support right now. Please call our helpline.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const telHref = `tel:${cms.clinicProfile.phoneValue.replace(/[^+\d]/g, '')}`;

  return (
    <div className="no-print fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-50 flex flex-col items-end">
      {open && (
        <div
          role="dialog"
          aria-label="24x7 Clinic AI Support Chat"
          className="mb-3 w-[calc(100vw-2rem)] sm:w-[380px] max-h-[75vh] sm:max-h-[560px] rounded-3xl bg-white border border-[#23084E]/15 shadow-2xl overflow-hidden flex flex-col"
        >
          {/* Header */}
          <div className="bg-gradient-to-r from-[#23084E] via-[#3A1478] to-[#5B21B6] px-4 py-3.5 text-white flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                <MessageCircleHeart className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h3 className="text-sm font-extrabold truncate">{copy.title}</h3>
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-500/25 border border-emerald-300/40 text-[9px] font-bold text-emerald-100 shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 animate-pulse" />
                    24×7
                  </span>
                </div>
                <p className="text-[11px] text-white/75 truncate">{copy.subtitle}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close chat"
              className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center transition shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Quick timing pill bar */}
          <div className="px-4 py-2 bg-[#FAF8FF] border-b border-[#23084E]/10 flex items-center justify-between gap-2 text-[10px] font-semibold text-[#23084E]/80">
            <span className="flex items-center gap-1 truncate">
              <Clock className="w-3 h-3 text-[#5B21B6] shrink-0" />
              <span className="truncate">{cms.clinicProfile.hoursValue[lang] || cms.clinicProfile.hoursValue.en}</span>
            </span>
            <a
              href={telHref}
              className="inline-flex items-center gap-1 text-[#5B21B6] font-bold hover:underline shrink-0"
            >
              <Phone className="w-3 h-3" />
              Call
            </a>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 bg-white">
            {messages.map((msg, idx) => (
              <div
                key={`${idx}-${msg.role}`}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? 'bg-[#23084E] text-white rounded-br-sm'
                      : 'bg-[#F5F1FF] text-[#23084E] border border-[#23084E]/8 rounded-bl-sm'
                  }`}
                >
                  {msg.text}
                </div>
              </div>
            ))}

            {busy && (
              <div className="flex justify-start">
                <div className="rounded-2xl rounded-bl-sm bg-[#F5F1FF] border border-[#23084E]/8 px-3.5 py-2.5 text-xs text-[#5B21B6] flex items-center gap-2 font-semibold">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Typing...
                </div>
              </div>
            )}

            {error && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-[11px] text-rose-700 font-semibold">
                {error}
              </div>
            )}

            {messages.length <= 1 && (
              <div className="pt-1 flex flex-wrap gap-1.5">
                {copy.quickPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void sendMessage(prompt)}
                    className="text-[11px] font-semibold px-2.5 py-1.5 rounded-xl bg-white border border-[#5B21B6]/25 text-[#23084E] hover:bg-violet-50 transition text-left"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            )}

            <div ref={endRef} />
          </div>

          {/* Book CTA */}
          <div className="px-4 py-2 bg-[#FAF8FF] border-t border-[#23084E]/10 flex items-center justify-between gap-2">
            <p className="text-[9.5px] text-[#23084E]/60 leading-tight">{copy.disclaimer}</p>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onBookClick();
              }}
              className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#5B21B6] hover:bg-[#4C1D95] text-white text-[10px] font-bold transition"
            >
              <CalendarCheck className="w-3 h-3" />
              {copy.bookCta}
            </button>
          </div>

          {/* Input */}
          <form
            onSubmit={handleSubmit}
            className="px-3 py-2.5 bg-white border-t border-[#23084E]/10 flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={copy.placeholder}
              maxLength={500}
              className="flex-1 px-3 py-2 rounded-xl bg-[#FAF8FF] border border-[#23084E]/15 text-xs text-[#23084E] focus:outline-none focus:ring-2 focus:ring-[#5B21B6]/30"
            />
            <button
              type="submit"
              disabled={busy || !input.trim()}
              aria-label="Send message"
              className="w-9 h-9 rounded-xl bg-[#23084E] hover:bg-[#3A1478] disabled:opacity-40 text-white flex items-center justify-center transition shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}

      {/* Launcher button */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="group relative inline-flex items-center gap-2.5 px-4 py-3 rounded-full bg-gradient-to-r from-[#23084E] via-[#3A1478] to-[#5B21B6] text-white shadow-xl hover:shadow-2xl hover:scale-[1.03] active:scale-[0.98] transition border border-white/20"
      >
        <span className="relative flex h-2.5 w-2.5">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-300 opacity-75" />
          <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-400" />
        </span>
        {open ? <X className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
        <span className="text-xs font-extrabold tracking-tight">{copy.launcher}</span>
      </button>
    </div>
  );
};
