// app/[locale]/form/[slug]/status/StatusInquiryClient.tsx
'use client';

import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  ClipboardCheck,
  AlertCircle,
  Copy,
  Check,
  RotateCcw,
  ArrowLeft,
  Calendar,
  Clock,
} from 'lucide-react';
import { inquireApplicantStatus } from '../actions';
import {
  formatTokenBodyDisplay,
  getTodayIsoInTimeZone,
} from '@/lib/form-engine-utils';
import {
  normalizeStatusConfig,
  getStatusToneStyle,
  PublicStatusStayRecord,
  ResolvedPublicStatusItem,
} from '@/lib/status-inquiry';
import ApplicantIdentityGate, {
  IdentityLookupPayload,
} from '@/components/public/form/ApplicantIdentityGate';
import MarkdownRenderer from '@/components/shared/MarkdownRenderer';
import StandaloneNotifier from '@/components/public/StandaloneNotifier';

import enDict from '@/messages/en.json';
import zhDict from '@/messages/zh.json';

interface StatusInquiryClientProps {
  initialForm: any;
  locale: string;
}

export default function StatusInquiryClient({
  initialForm,
  locale,
}: StatusInquiryClientProps) {
  const searchParams = useSearchParams();
  const isZh = locale === 'zh';
  const t = (isZh ? zhDict.ApplyForm : enDict.ApplyForm) as Record<string, any>;

  const rawUrlToken = searchParams.get('token');
  const urlToken = rawUrlToken
    ? rawUrlToken.replace(/\s+/g, '').toUpperCase()
    : null;
  const isTest = searchParams.get('test') === 'true';
  const isStandalone =
    initialForm?.schema?.isStandalone ||
    searchParams.get('standalone') === 'true';

  const statusConfig = normalizeStatusConfig(initialForm?.status_config);
  const eventCode =
    initialForm?.events?.code || initialForm?.schema?.interimEventCode || 'MMC';
  const eventTimezone = initialForm?.events?.timezone || 'Asia/Hong_Kong';

  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [verifiedToken, setVerifiedToken] = useState<string | null>(null);
  const [statusRecords, setStatusRecords] = useState<
    PublicStatusStayRecord[] | null
  >(null);
  const [isCopied, setIsCopied] = useState(false);
  const [hasAutoCheckedUrlToken, setHasAutoCheckedUrlToken] = useState(false);

  const formTitle = isZh
    ? initialForm.schema?.titleZh ||
      initialForm.schema?.titleEn ||
      initialForm.title ||
      ''
    : initialForm.schema?.titleEn ||
      initialForm.schema?.titleZh ||
      initialForm.title ||
      '';

  const introMarkdown = isZh
    ? statusConfig.introZh || statusConfig.introEn || ''
    : statusConfig.introEn || statusConfig.introZh || '';

  const formatEventDateOnly = (isoTimestamp?: string) => {
    if (!isoTimestamp) return '';
    const parsed = new Date(isoTimestamp);
    if (Number.isNaN(parsed.getTime())) return '';
    return getTodayIsoInTimeZone(eventTimezone, parsed);
  };

  const mapErrorCode = (code?: string) => {
    switch (code) {
      case 'invalid_token':
        return t.invalidToken;
      case 'missing_identity':
        return t.recoveryErrorMissing;
      case 'not_found':
      case 'multiple_matches':
        return t.recoveryErrorFailed;
      default:
        return t.recoveryErrorFailed;
    }
  };

  const applyInquiryResponse = (
    res: Awaited<ReturnType<typeof inquireApplicantStatus>>,
    fallbackToken?: string
  ) => {
    if (res.success) {
      const normalizedRecords: PublicStatusStayRecord[] =
        Array.isArray(res.records) && res.records.length > 0
          ? res.records
          : [{ createdAt: '', items: res.items || [] }];
      setVerifiedToken(res.applicantToken || fallbackToken || '');
      setStatusRecords(normalizedRecords);
    } else {
      setErrorMsg(mapErrorCode(res.errorCode));
    }
  };

  useEffect(() => {
    if (urlToken && !hasAutoCheckedUrlToken) {
      setHasAutoCheckedUrlToken(true);
      setIsLoading(true);
      inquireApplicantStatus({
        formId: initialForm.id,
        eventCode,
        mode: 'token',
        token: urlToken,
        isTest,
      })
        .then((res) => applyInquiryResponse(res, urlToken))
        .catch(() => setErrorMsg(t.invalidToken))
        .finally(() => setIsLoading(false));
    }
  }, [urlToken, hasAutoCheckedUrlToken, initialForm.id, eventCode, isTest]);

  const handleLookup = async (payload: IdentityLookupPayload) => {
    setErrorMsg(null);
    setIsLoading(true);
    try {
      const res =
        payload.mode === 'token'
          ? await inquireApplicantStatus({
              formId: initialForm.id,
              eventCode,
              mode: 'token',
              token: payload.token,
              isTest,
            })
          : await inquireApplicantStatus({
              formId: initialForm.id,
              eventCode,
              mode: 'identity',
              name: payload.name,
              phone: payload.phone,
              isTest,
            });

      applyInquiryResponse(
        res,
        payload.mode === 'token' ? payload.token : ''
      );
    } catch {
      setErrorMsg(
        payload.mode === 'token' ? t.invalidToken : t.recoveryErrorFailed
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleReset = () => {
    setVerifiedToken(null);
    setStatusRecords(null);
    setErrorMsg(null);
  };

  const renderFullItems = (items: ResolvedPublicStatusItem[]) => {
    if (items.length === 0) {
      return (
        <div className="p-8 bg-surface-base rounded-2xl border border-surface-dark text-center text-sm text-ink-muted">
          {t.statusNoItemsYet}
        </div>
      );
    }

    const metaItems = items.filter(
      (i) => i.type === 'date' || i.type === 'text'
    );
    const selectItems = items.filter((i) => (i.type || 'select') === 'select');

    return (
      <div className="space-y-4">
        {metaItems.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {metaItems.map((item) => {
              const fieldLabel = isZh ? item.fieldLabelZh : item.fieldLabelEn;
              const displayVal = isZh ? item.optionLabelZh : item.optionLabelEn;
              return (
                <div
                  key={item.key}
                  className="p-4 rounded-2xl bg-surface-base border border-surface-dark flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {item.type === 'date' && (
                      <Calendar className="w-4 h-4 text-primary shrink-0" />
                    )}
                    <span className="text-xs font-bold text-ink-muted truncate">
                      {fieldLabel}
                    </span>
                  </div>
                  <span
                    className={`text-sm font-bold text-ink-primary shrink-0 ${
                      item.type === 'date' ? 'font-mono' : ''
                    }`}
                  >
                    {displayVal}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {selectItems.map((item) => {
          const toneStyle = getStatusToneStyle(item.tone);
          const fieldLabel = isZh ? item.fieldLabelZh : item.fieldLabelEn;
          const optionLabel = isZh ? item.optionLabelZh : item.optionLabelEn;
          const instruction = isZh
            ? item.instructionZh || item.instructionEn
            : item.instructionEn || item.instructionZh;

          return (
            <div
              key={item.key}
              className="p-5 md:p-6 rounded-2xl bg-surface-base border border-surface-dark space-y-3"
            >
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <h2 className="text-base font-bold text-ink-primary">
                  {fieldLabel}
                </h2>
                <span
                  className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-bold border ${toneStyle.publicBadgeClass}`}
                >
                  {optionLabel}
                </span>
              </div>

              {instruction && (
                <div className="pt-3 border-t border-surface-dark/70">
                  <MarkdownRenderer
                    content={instruction}
                    baseHeadingLevel={4}
                    className="text-[15px] leading-[1.8] text-ink-body"
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  const renderCompactStayCard = (
    record: PublicStatusStayRecord,
    idx: number
  ) => {
    const submittedDate = formatEventDateOnly(record.createdAt);
    const metaItems = record.items.filter(
      (i) => i.type === 'date' || i.type === 'text'
    );
    const selectItems = record.items.filter(
      (i) => (i.type || 'select') === 'select'
    );

    return (
      <div
        key={`${record.createdAt}-${idx}`}
        className="p-4 sm:p-5 rounded-2xl bg-surface-base border border-surface-dark/80 space-y-3"
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          {submittedDate && (
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted">
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span>
                {t.statusSubmittedOn || (isZh ? '提交日期' : 'Submitted')}{' '}
                <span className="font-mono">{submittedDate}</span>
              </span>
            </div>
          )}

          <div className="flex items-center gap-2 flex-wrap">
            {selectItems.map((item) => {
              const toneStyle = getStatusToneStyle(item.tone);
              const fieldLabel = isZh ? item.fieldLabelZh : item.fieldLabelEn;
              const optionLabel = isZh
                ? item.optionLabelZh
                : item.optionLabelEn;
              return (
                <span
                  key={item.key}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold border ${toneStyle.publicBadgeClass}`}
                >
                  <span className="opacity-75 font-semibold">{fieldLabel}:</span>
                  <span>{optionLabel}</span>
                </span>
              );
            })}
          </div>
        </div>

        {metaItems.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {metaItems.map((item) => {
              const fieldLabel = isZh ? item.fieldLabelZh : item.fieldLabelEn;
              const displayVal = isZh ? item.optionLabelZh : item.optionLabelEn;
              return (
                <div
                  key={item.key}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-card border border-surface-dark/70 text-xs"
                >
                  {item.type === 'date' && (
                    <Calendar className="w-3.5 h-3.5 text-primary shrink-0" />
                  )}
                  <span className="text-ink-muted font-medium">
                    {fieldLabel}:
                  </span>
                  <span
                    className={`font-bold text-ink-primary ${
                      item.type === 'date' ? 'font-mono' : ''
                    }`}
                  >
                    {displayVal}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {selectItems.map((item) => {
          const instruction = isZh
            ? item.instructionZh || item.instructionEn
            : item.instructionEn || item.instructionZh;
          if (!instruction) return null;
          return (
            <div
              key={`${item.key}-inst`}
              className="pt-2.5 border-t border-surface-dark/60"
            >
              <MarkdownRenderer
                content={instruction}
                baseHeadingLevel={4}
                className="text-sm leading-[1.75] text-ink-body"
              />
            </div>
          );
        })}

        {record.items.length === 0 && (
          <p className="text-xs text-ink-muted">{t.statusNoItemsYet}</p>
        )}
      </div>
    );
  };

  if (!statusConfig.enabled && !isTest) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-surface-base px-4 font-sans text-ink-muted">
        <StandaloneNotifier
          isStandalone={Boolean(isStandalone)}
          locale={locale}
          forceStandaloneParam
        />
        <div className="max-w-md w-full bg-surface-card p-8 rounded-3xl border border-surface-dark text-center space-y-3">
          <AlertCircle className="w-10 h-10 text-ink-muted mx-auto" />
          <h1 className="text-lg font-bold text-ink-primary">
            {t.statusInquiryUnavailable}
          </h1>
        </div>
      </div>
    );
  }

  const isMultiStay = Boolean(statusRecords && statusRecords.length > 1);
  const latestRecord = statusRecords?.[0] || null;
  const previousRecords = statusRecords ? statusRecords.slice(1) : [];

  return (
    <div
      className={`min-h-screen py-12 px-4 sm:px-6 font-sans transition-colors ${
        isTest ? 'bg-surface-test' : 'bg-surface-base'
      }`}
    >
      <StandaloneNotifier
        isStandalone={Boolean(isStandalone)}
        locale={locale}
        forceStandaloneParam
      />

      <div className="max-w-2xl mx-auto space-y-6">
        {!isStandalone && initialForm?.events?.short_id && (
          <Link
            href={`/${locale}/event/${initialForm.events.slug || initialForm.events.short_id}`}
            className="group inline-flex items-center text-[13px] font-semibold text-ink-muted hover:text-primary transition-colors"
          >
            <ArrowLeft className="w-4 h-4 mr-1.5 transition-transform group-hover:-translate-x-0.5" />
            <span>{t.back}</span>
          </Link>
        )}

        {isTest && (
          <div className="bg-amber-50 border-2 border-amber-300 text-amber-900 px-5 py-4 rounded-2xl text-sm font-bold flex items-center shadow-lg">
            <AlertCircle className="w-6 h-6 mr-3 text-amber-600 shrink-0" />
            {t.testModeBanner}
          </div>
        )}

        <div className="bg-surface-card rounded-3xl shadow-xs border border-surface-dark overflow-hidden">
          {initialForm.schema?.bannerImageUrl && (
            <img
              src={initialForm.schema.bannerImageUrl}
              alt="Banner"
              className="w-full h-auto object-contain block bg-surface-cream border-b border-surface-dark"
            />
          )}

          <div className="p-8 md:p-10 space-y-6">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-primary">
                <ClipboardCheck className="w-4 h-4" />
                <span>{t.statusInquiryBadge}</span>
              </div>
              <h1 className="text-[22px] md:text-[28px] font-extrabold text-ink-primary tracking-tight leading-[1.3]">
                {formTitle}
              </h1>
            </div>

            {statusRecords === null ? (
              <div className="space-y-6 pt-2">
                <p className="text-sm text-ink-body leading-relaxed">
                  {t.statusInquirySubtitle}
                </p>

                <ApplicantIdentityGate
                  eventCode={eventCode}
                  t={t}
                  isLoading={isLoading}
                  errorMessage={errorMsg}
                  initialTokenBody={
                    urlToken ? formatTokenBodyDisplay(urlToken, eventCode) : ''
                  }
                  submitLabel={t.statusCheckButton}
                  onClearError={() => setErrorMsg(null)}
                  onSubmitLookup={handleLookup}
                />
              </div>
            ) : (
              <div className="space-y-6 pt-2 animate-in fade-in">
                {verifiedToken && (
                  <div className="p-4 bg-surface-cream border border-primary-border rounded-2xl flex items-center justify-between gap-4">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted block">
                        {t.yourApplicantToken}
                      </span>
                      <code className="text-lg font-bold font-mono text-primary tracking-wider">
                        {verifiedToken}
                      </code>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(verifiedToken);
                        setIsCopied(true);
                        setTimeout(() => setIsCopied(false), 2000);
                      }}
                      className="p-2.5 bg-surface-card hover:bg-primary-soft text-ink-muted hover:text-primary border border-surface-dark rounded-xl transition-colors cursor-pointer"
                    >
                      {isCopied ? (
                        <Check className="w-4 h-4 text-status-success" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                )}

                {introMarkdown && (
                  <MarkdownRenderer
                    content={introMarkdown}
                    baseHeadingLevel={3}
                    className="text-base leading-[1.8] text-ink-body"
                  />
                )}

                {/* SINGLE RECORD VIEW (Standard Retreat Form Parity) */}
                {!isMultiStay && latestRecord && (
                  <div className="space-y-3">
                    {(statusConfig.historyLimit ?? 1) > 1 &&
                      latestRecord.createdAt && (
                        <div className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                          <Clock className="w-3.5 h-3.5" />
                          <span>
                            {t.statusSubmittedOn ||
                              (isZh ? '提交日期' : 'Submitted')}{' '}
                            <span className="font-mono">
                              {formatEventDateOnly(latestRecord.createdAt)}
                            </span>
                          </span>
                        </div>
                      )}
                    {renderFullItems(latestRecord.items)}
                  </div>
                )}

                {/* MULTI-STAY STACKED VIEW (Lodge Form: Latest Emphasized + Compact Earlier Stays) */}
                {isMultiStay && latestRecord && (
                  <div className="space-y-6">
                    {/* LATEST STAY CARD */}
                    <div className="p-5 sm:p-6 rounded-2xl bg-surface-card border-2 border-primary-border shadow-xs space-y-4">
                      <div className="flex items-center justify-between gap-2 flex-wrap pb-3 border-b border-surface-dark/70">
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-primary-soft text-primary border border-primary-border">
                          {t.statusLatestRecord ||
                            (isZh ? '最新申請紀錄' : 'Latest Record')}
                        </span>
                        {latestRecord.createdAt && (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                            <Clock className="w-3.5 h-3.5" />
                            <span>
                              {t.statusSubmittedOn ||
                                (isZh ? '提交日期' : 'Submitted')}{' '}
                              <span className="font-mono">
                                {formatEventDateOnly(latestRecord.createdAt)}
                              </span>
                            </span>
                          </span>
                        )}
                      </div>

                      {renderFullItems(latestRecord.items)}
                    </div>

                    {/* EARLIER STAY CARDS */}
                    {previousRecords.length > 0 && (
                      <div className="space-y-3">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-ink-muted px-1">
                          {t.statusPreviousRecords ||
                            (isZh ? '過往申請紀錄' : 'Previous Records')}
                        </h3>
                        <div className="space-y-3">
                          {previousRecords.map((rec, idx) =>
                            renderCompactStayCard(rec, idx)
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="pt-4 border-t border-surface-dark text-center">
                  <button
                    type="button"
                    onClick={handleReset}
                    className="inline-flex items-center text-sm font-semibold text-ink-muted hover:text-primary transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4 mr-2" />
                    <span>{t.statusCheckAnother}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}