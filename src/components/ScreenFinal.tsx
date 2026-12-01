import { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  FileText,
  Film,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import { MasterTimeline, recordMasterVideoBlob } from '../lib/clipRenderer';
import { generateSrtContent } from '../lib/subtitleUtils';
import { SceneConfig } from '../types';
import VideoStagePlayer from './VideoStagePlayer';

interface ScreenFinalProps {
  timeline: MasterTimeline;
  scene: SceneConfig;
  creatorName: string;
  onChangeCreatorName: (name: string) => void;
  onBack: () => void;
  onStartOver: () => void;
}

export default function ScreenFinal({
  timeline,
  scene,
  creatorName,
  onChangeCreatorName,
  onBack,
  onStartOver,
}: ScreenFinalProps) {
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportError, setExportError] = useState<string | null>(null);
  const [downloadedOnce, setDownloadedOnce] = useState(false);

  const displayName = creatorName.trim() || 'Jae Yun Park';
  const creditText = `Made with Google AI Studio · Script by ${displayName}`;

  const handleDownloadVideo = async () => {
    setIsExporting(true);
    setExportProgress(0);
    setExportError(null);
    try {
      const blob = await recordMasterVideoBlob(
        timeline,
        scene,
        displayName,
        (pct) => setExportProgress(pct)
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `lets-make-movie-${displayName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'clip'}.webm`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      setDownloadedOnce(true);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Unable to export video in this browser.'
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handleDownloadSrt = () => {
    const srt = generateSrtContent(timeline.captions);
    const blob = new Blob([srt], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'lets-make-movie-subtitles.srt';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  };

  return (
    <section className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
      <div className="mb-6">
        <p className="text-sm font-medium text-[#2D6A5B]">
          Step 5 of 5 · Final Film & Download
        </p>
        <h1 className="font-display mt-1 text-3xl font-bold tracking-tight text-[#1F2924] sm:text-4xl">
          Your 30-second English film is ready
        </h1>
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-[#526058] sm:text-lg">
          Watch the complete film with end credits, personalize your script credit, and download the video with English voice and burned-in subtitles.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Final Player */}
        <div className="lg:col-span-8">
          <VideoStagePlayer
            timeline={timeline}
            scene={scene}
            creatorName={displayName}
          />
        </div>

        {/* Credit & Download Panel */}
        <div className="space-y-5 lg:col-span-4">
          <div className="rounded-3xl border border-[#DCE0D6] bg-white p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Film className="h-5 w-5 text-[#2D6A5B]" />
              <h2 className="font-display text-xl font-bold text-[#1F2924]">
                Film Credit
              </h2>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-semibold text-[#3A4640]">
                Script Writer Name
              </label>
              <input
                type="text"
                value={creatorName}
                onChange={(e) => onChangeCreatorName(e.target.value)}
                placeholder="Enter your name"
                className="w-full min-h-[48px] rounded-xl border border-[#DCE0D6] bg-[#FAFAF8] px-4 py-3 text-base font-semibold text-[#1F2924] focus:border-[#2D6A5B] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="rounded-2xl border border-[#E5E8E0] bg-[#F5F6F2] p-4 text-center">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#66756D]">
                Displayed End Credit
              </p>
              <p className="mt-1.5 font-display text-base font-bold text-[#1F2924]">
                {creditText}
              </p>
            </div>

            {exportError && (
              <div
                role="alert"
                className="rounded-xl border border-[#E6C5B8] bg-[#FCF3EE] p-3.5 text-sm font-medium text-[#7E3820]"
              >
                {exportError}
              </div>
            )}

            {downloadedOnce && !isExporting && (
              <div className="flex items-center gap-2 rounded-xl border border-[#C6DDD4] bg-[#EDF5F1] px-3.5 py-2.5 text-sm font-semibold text-[#205144]">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#2D6A5B]" />
                <span>Video file saved to your device.</span>
              </div>
            )}

            <button
              type="button"
              disabled={isExporting}
              onClick={handleDownloadVideo}
              className="inline-flex w-full min-h-[56px] items-center justify-center gap-2.5 rounded-2xl bg-[#2D6A5B] px-6 py-4 text-lg font-bold text-white hover:bg-[#245549] disabled:opacity-80 transition-all cursor-pointer"
            >
              {isExporting ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  <span className="tabular-nums">Rendering Video ({exportProgress}%)</span>
                </>
              ) : (
                <>
                  <Download className="h-5 w-5" />
                  <span>Download 30s Video</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleDownloadSrt}
              className="inline-flex w-full min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-[#DCE0D6] bg-white px-5 py-3 text-base font-semibold text-[#3A4640] hover:bg-[#EAECE5] transition-colors cursor-pointer"
            >
              <FileText className="h-5 w-5" />
              <span>Download Subtitles (.srt)</span>
            </button>
          </div>

          <div className="rounded-2xl border border-[#DCE0D6] bg-white p-4 text-center text-sm font-medium text-[#526058]">
            {creditText}
          </div>
        </div>
      </div>

      {/* Bottom Navigation */}
      <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[54px] items-center justify-center gap-2 rounded-2xl border border-[#DCE0D6] bg-white px-6 py-3.5 text-base font-semibold text-[#3A4640] hover:bg-[#EAECE5] transition-colors cursor-pointer"
        >
          <ArrowLeft className="h-5 w-5" />
          <span>Back to Video Clips</span>
        </button>

        <button
          type="button"
          onClick={onStartOver}
          className="inline-flex min-h-[54px] items-center justify-center gap-2 rounded-2xl border border-[#DCE0D6] bg-white px-6 py-3.5 text-base font-semibold text-[#2D6A5B] hover:bg-[#EDF5F1] transition-colors cursor-pointer"
        >
          <RotateCcw className="h-5 w-5" />
          <span>Create Another Short Film</span>
        </button>
      </div>
    </section>
  );
}
