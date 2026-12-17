import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  AnswerEvaluationMethod,
  AnswerEvaluationStatus,
  EvaluationAuditEntry,
  RankingEntry,
  TeamStanding,
} from '../types/quiz.ts';

export interface ExportReportPayload {
  competitionName: string;
  competitionMode: string;
  scoringPolicyLabel?: string;
  snapshotVersion?: number;
  finalisedAt?: string;
  finalisedBy?: string;
  tieBreakerMethod?: string;
  rankings: RankingEntry[];
  teamStandings: TeamStanding[];
  questionAnalytics?: Array<{
    orderIndex: number;
    questionType: string;
    questionText: string;
    originalMarks: number;
    totalResponses: number;
    correctResponses: number;
    accuracyPercent: number;
    avgElapsedMs: number;
  }>;
  answerLedger?: Array<{
    participantCode: string;
    questionOrder: number;
    questionText: string;
    answerJson: unknown;
    isCorrect: boolean;
    elapsedMs: number;
    originalMarks?: number;
    totalMarks: number;
    evaluationMethod?: AnswerEvaluationMethod;
    evaluationStatus?: AnswerEvaluationStatus;
    evaluatedBy?: string | null;
    evaluatedByRole?: string | null;
    evaluatedAt?: string | null;
    evaluationNotes?: string;
    evaluationHistory?: EvaluationAuditEntry[];
  }>;
}

function safeSlug(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'noor-show-26'
  );
}

function formatMembers(r: RankingEntry): string {
  return (r.members || [])
    .map((m) => `${m.candidateName || 'Unknown'} (${m.admissionNumber})`)
    .join(', ');
}

function getIncorrect(r: RankingEntry): number {
  return typeof r.incorrectCount === 'number'
    ? r.incorrectCount
    : Math.max(0, r.answeredCount - r.correctCount);
}

function getUnanswered(r: RankingEntry): number {
  return typeof r.unansweredCount === 'number' ? r.unansweredCount : 0;
}

function getPercentage(r: RankingEntry): number {
  return typeof r.percentage === 'number' ? r.percentage : 0;
}

export function exportReportToExcel(data: ExportReportPayload) {
  const wb = XLSX.utils.book_new();

  const rankingRows = data.rankings.map((r) => ({
    Rank: r.isTied ? `${r.rank} (Tied)` : r.rank,
    'Participant Code': r.participantCode,
    'Candidate / Team Members': formatMembers(r),
    'NOOR SHOW Team': r.teams.join(', '),
    'Correct Answers': r.correctCount,
    'Incorrect Answers': getIncorrect(r),
    'Unanswered Questions': getUnanswered(r),
    'Tie-Breaker Marks': r.tieBreakerMarks,
    'Total Marks': r.totalScore,
    'Percentage (%)': `${getPercentage(r).toFixed(2)}%`,
    'Total Answer Time (s)': (r.totalElapsedMs / 1000).toFixed(2),
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rankingRows), 'Rankings');

  const teamRows = data.teamStandings.map((t, idx) => ({
    Position: idx + 1,
    'NOOR SHOW Team': t.team,
    Participants: t.participantsCount,
    'Total Marks': t.totalScore,
    'Average Marks': t.averageScore,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(teamRows), 'NOOR SHOW Teams');

  if (data.questionAnalytics && data.questionAnalytics.length > 0) {
    const qaRows = data.questionAnalytics.map((q) => ({
      'Q#': q.orderIndex,
      Type: q.questionType,
      Question: q.questionText,
      'Original Marks': q.originalMarks,
      Responses: q.totalResponses,
      Correct: q.correctResponses,
      'Accuracy %': `${q.accuracyPercent}%`,
      'Avg Time (s)': (q.avgElapsedMs / 1000).toFixed(2),
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(qaRows), 'Question Analytics');
  }

  if (data.answerLedger && data.answerLedger.length > 0) {
    const ledgerRows = data.answerLedger.map((a) => {
      const status = a.evaluationStatus || (a.isCorrect ? 'auto_correct' : 'auto_incorrect');
      const statusLabel =
        status === 'auto_correct'
          ? 'Auto Correct'
          : status === 'manual_full'
            ? 'Manual Full'
            : status === 'manual_partial'
              ? 'Partially Correct'
              : status === 'pending_manual'
                ? 'Pending Evaluation'
                : status === 'manual_rejected'
                  ? 'Rejected'
                  : 'Incorrect';
      const historySummary = (a.evaluationHistory || [])
        .map(
          (h) =>
            `${h.previousMarks}->${h.newMarks} (${h.newStatus}) by ${h.changedBy} @ ${h.changedAt}`,
        )
        .join(' | ');
      return {
        'Participant Code': a.participantCode,
        'Q#': a.questionOrder,
        Question: a.questionText,
        'Submitted Answer':
          typeof a.answerJson === 'string' ? a.answerJson : JSON.stringify(a.answerJson),
        'Evaluation Method': a.evaluationMethod === 'manual' ? 'Manual' : 'Automatic',
        'Evaluation Status': statusLabel,
        'Original Marks': a.originalMarks ?? a.totalMarks,
        'Awarded Marks': a.totalMarks,
        'Evaluated By': a.evaluatedBy || 'System',
        'Evaluated At': a.evaluatedAt ? new Date(a.evaluatedAt).toLocaleString() : '',
        'Evaluation Notes': a.evaluationNotes || '',
        'Audit History': historySummary,
        'Response Time (s)': (a.elapsedMs / 1000).toFixed(2),
      };
    });
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(ledgerRows),
      'Question Breakdown',
    );
  }

  const suffix = data.snapshotVersion ? `-v${data.snapshotVersion}` : '';
  XLSX.writeFile(wb, `NOOR-SHOW-26-${safeSlug(data.competitionName)}${suffix}.xlsx`);
}

export function exportReportToCsv(data: ExportReportPayload) {
  const rows = data.rankings.map((r) => ({
    Rank: r.isTied ? `${r.rank} (Tied)` : r.rank,
    'Participant Code': r.participantCode,
    'Candidate / Team Members': formatMembers(r),
    'NOOR SHOW Team': r.teams.join(', '),
    'Correct Answers': r.correctCount,
    'Incorrect Answers': getIncorrect(r),
    'Unanswered Questions': getUnanswered(r),
    'Tie-Breaker Marks': r.tieBreakerMarks,
    'Total Marks': r.totalScore,
    'Percentage (%)': `${getPercentage(r).toFixed(2)}%`,
    'Total Answer Time (s)': (r.totalElapsedMs / 1000).toFixed(2),
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  const csv = XLSX.utils.sheet_to_csv(ws);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const suffix = data.snapshotVersion ? `-v${data.snapshotVersion}` : '';
  a.download = `NOOR-SHOW-26-${safeSlug(data.competitionName)}${suffix}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function exportReportToPdf(data: ExportReportPayload) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Official NOOR SHOW 26 Header Strip
  doc.setFillColor(31, 157, 66); // Emerald #1F9D42
  doc.rect(0, 0, pageWidth, 64, 'F');
  doc.setFillColor(102, 45, 145); // Deep Purple #662D91 accent strip
  doc.rect(0, 64, pageWidth, 5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('NOOR SHOW 26 — OFFICIAL COMPETITION REPORT', 40, 32);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text('Rekindle the Legacy  ·  Live Quiz Management Platform', 40, 50);

  // Competition Metadata
  doc.setTextColor(35, 31, 32);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(data.competitionName, 40, 96);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(90, 97, 101);
  const metaParts = [
    `Mode: ${data.competitionMode === 'team' ? 'Team' : 'Individual'}`,
    data.scoringPolicyLabel || 'Scoring: Original Marks Only (Time for Tie-Break)',
    data.snapshotVersion ? `Snapshot v${data.snapshotVersion}` : 'Live Standings',
    data.finalisedBy ? `Finalised by: ${data.finalisedBy}` : null,
    `Generated: ${new Date().toLocaleString()}`,
  ].filter(Boolean);
  doc.text(metaParts.join('  ·  '), 40, 113);

  // Rankings Table
  doc.setTextColor(35, 31, 32);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('1. Participant Scoreboard & Rankings', 40, 140);

  autoTable(doc, {
    startY: 148,
    head: [
      [
        'Rank',
        'Code',
        'Candidate / Team Members',
        'Team',
        'Correct',
        'Incorrect',
        'Unans.',
        'Total Marks',
        '%',
        'Answer Time (Tie-Break)',
      ],
    ],
    body: data.rankings.map((r) => [
      r.isTied ? `${r.rank}*` : String(r.rank),
      r.participantCode,
      formatMembers(r),
      r.teams.join(', '),
      String(r.correctCount),
      String(getIncorrect(r)),
      String(getUnanswered(r)),
      r.totalScore.toFixed(2),
      `${getPercentage(r).toFixed(1)}%`,
      `${(r.totalElapsedMs / 1000).toFixed(2)}s`,
    ]),
    headStyles: { fillColor: [31, 157, 66], textColor: 255, fontSize: 8 },
    bodyStyles: { fontSize: 8, textColor: [35, 31, 32] },
    alternateRowStyles: { fillColor: [248, 250, 249] },
    margin: { left: 40, right: 40 },
  });

  // NOOR SHOW Team Standings
  const afterRankY =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 300;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(102, 45, 145);
  doc.text('2. NOOR SHOW House Standings', 40, afterRankY + 28);

  autoTable(doc, {
    startY: afterRankY + 36,
    head: [['Pos', 'NOOR SHOW Team', 'Participants', 'Total Marks', 'Average Marks']],
    body: data.teamStandings.map((t, i) => [
      String(i + 1),
      t.team,
      String(t.participantsCount),
      t.totalScore.toFixed(2),
      t.averageScore.toFixed(2),
    ]),
    headStyles: { fillColor: [102, 45, 145], textColor: 255, fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: [35, 31, 32] },
    margin: { left: 40, right: 40 },
  });

  if (data.questionAnalytics && data.questionAnalytics.length > 0) {
    const afterTeamY =
      (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 460;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(35, 31, 32);
    doc.text('3. Question Accuracy Summary', 40, afterTeamY + 28);

    autoTable(doc, {
      startY: afterTeamY + 36,
      head: [
        ['Q#', 'Type', 'Question', 'Original Marks', 'Responses', 'Correct', 'Accuracy', 'Avg Time'],
      ],
      body: data.questionAnalytics.map((q) => [
        String(q.orderIndex),
        q.questionType,
        q.questionText.slice(0, 75),
        q.originalMarks.toFixed(1),
        String(q.totalResponses),
        String(q.correctResponses),
        `${q.accuracyPercent}%`,
        `${(q.avgElapsedMs / 1000).toFixed(1)}s`,
      ]),
      headStyles: { fillColor: [35, 31, 32], textColor: 255, fontSize: 8 },
      bodyStyles: { fontSize: 8, textColor: [35, 31, 32] },
      margin: { left: 40, right: 40 },
    });
  }

  const suffix = data.snapshotVersion ? `-v${data.snapshotVersion}` : '';
  doc.save(`NOOR-SHOW-26-${safeSlug(data.competitionName)}${suffix}.pdf`);
}
