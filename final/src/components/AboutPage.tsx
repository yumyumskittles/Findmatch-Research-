import React from 'react';
import { Layers, ShieldCheck, Sparkles, Target } from 'lucide-react';

// About page: explains what the app does and how matching works.
export const AboutPage: React.FC<{ storageLabel: string }> = ({ storageLabel }) => {
  return (
    <div className="space-y-10">
      <div>
        <div className="flex items-center gap-3">
          <span className="w-2.5 h-2.5 bg-[#E53935] inline-block" aria-hidden="true" />
          <span className="text-[13px] font-bold tracking-[0.25em] uppercase text-[#6C5CE7]">
            Thesis Prototype
          </span>
        </div>
        <h1 className="font-display text-3xl md:text-5xl font-semibold text-[#111111] mt-2 tracking-tight">
          How FindMatch Works
        </h1>
        <p className="text-[17px] text-[#333333] mt-3 max-w-2xl leading-relaxed">
          FindMatch is a research prototype designed to distinguish near-identical lost and found belongings — such as two black water bottles or five gray umbrellas — by combining fine-grained visual inspection with distinctive mark matching.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white rounded-[24px] p-7 shadow-[0_14px_34px_rgba(60,70,120,0.08)] space-y-3">
          <div className="w-11 h-11 rounded-2xl bg-[#F3EEFB] text-[#6C5CE7] flex items-center justify-center">
            <Layers className="w-5 h-5" />
          </div>
          <h2 className="font-display text-xl font-semibold text-[#111111]">
            01. Multi-Stage Feature Extraction
          </h2>
          <p className="text-sm text-[#333333] leading-relaxed">
            Every validated JPG/PNG is oriented, resized to an 800px longest side, smoothed with a 3×3 Gaussian filter to reduce noise, and lighting-normalized (gray-world color balance and contrast stretch). It is then described by an 8×4×4 HSV histogram and 64-bit dHash (the baseline), an in-browser CLIP embedding of the whole photo plus the square crop that most looks like an object (to ignore background), and a sentence embedding of the description.
          </p>
        </div>

        <div className="bg-white rounded-[24px] p-7 shadow-[0_14px_34px_rgba(60,70,120,0.08)] space-y-3">
          <div className="w-11 h-11 rounded-2xl bg-[#F3EEFB] text-[#6C5CE7] flex items-center justify-center">
            <Sparkles className="w-5 h-5" />
          </div>
          <h2 className="font-display text-xl font-semibold text-[#111111]">
            02. Rubric-Driven Visual Comparison
          </h2>
          <p className="text-sm text-[#333333] leading-relaxed">
            Candidates are compared against the query photo with CLIP (30% whole photo, 70% object crop). Each mark the owner describes (sticker, scratch, logo, label, pin) that is also recorded on the found item adds +0.12; each described mark that is missing subtracts 0.15.
          </p>
        </div>

        <div className="bg-white rounded-[24px] p-7 shadow-[0_14px_34px_rgba(60,70,120,0.08)] space-y-3">
          <div className="w-11 h-11 rounded-2xl bg-[#F3EEFB] text-[#6C5CE7] flex items-center justify-center">
            <Target className="w-5 h-5" />
          </div>
          <h2 className="font-display text-xl font-semibold text-[#111111]">
            03. Tunable Image-Text Fusion
          </h2>
          <p className="text-sm text-[#333333] leading-relaxed">
            Final score = α·S_image + (1 − α)·S_text with α = 0.60, where S_text adds +0.10 per matched mark. Photo-only queries switch to α = 1.00. The Evaluation page compares baseline, image-only, text-only and combined on the same queries with Top-1, Top-5, MRR and McNemar's test.
          </p>
        </div>

        <div className="bg-white rounded-[24px] p-7 shadow-[0_14px_34px_rgba(60,70,120,0.08)] space-y-3">
          <div className="w-11 h-11 rounded-2xl bg-[#F3EEFB] text-[#6C5CE7] flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <h2 className="font-display text-xl font-semibold text-[#111111]">
            04. Privacy &amp; In-Person Verification
          </h2>
          <p className="text-sm text-[#333333] leading-relaxed">
            Records are stored in: {storageLabel}. FindMatch never declares ownership automatically. The owner marks a candidate as theirs (or not theirs), and the item is held as pending until staff verify it in person.
          </p>
        </div>
      </div>
    </div>
  );
};
