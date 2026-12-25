export const benchmarkMeaningCards = [
  {
    title: "LongMemEval",
    summary:
      "Tests long-range episodic memory: can the system recover facts and updates from a large personal-memory history and answer with the right evidence?",
    detail: "Latest full run, 22 October 2026: 500 questions with a separate answer model and judge.",
  },
  {
    title: "LoCoMo",
    summary:
      "Tests conversational memory: multi-session QA over long dialogues, including temporal, single-hop, and multi-hop questions.",
    detail:
      "AutoMem's own LoCoMo run (10 conversations, 1,986 questions) is a diagnostic, because its harness looks up the evidence for each question. For accuracy, use the neutral benchmark score above.",
  },
  {
    title: "Recall@5",
    summary:
      "Separates retrieval from answer synthesis: did the top five results include at least one session that supports the answer?",
    detail:
      "LongMemEval full reached recall@5 97.60%. For 51 of its 73 wrong answers, every labelled supporting session was among the ten results recall returned.",
  },
];

export const benchmarkComparisonRows = [
  {
    label: "AutoMem canonical runs",
    status: "official rerun",
    note: "Taken from the main repository's experiment log, with a pinned judge and a committed run manifest.",
  },
  {
    label: "Mem0, Zep/Graphiti, Letta, A-MEM",
    status: "external reported",
    note: "Useful research and market context when cited from their own artifacts, but not AutoMem-controlled reruns.",
  },
  {
    label: "External memory systems",
    status: "context only",
    note: "Benchmarks are not apples-to-apples unless dataset version, extraction policy, answer model, judge, context budget, and scale are aligned.",
  },
  {
    label: "BEAM (neutral harness)",
    status: "apples-to-apples",
    note: "The one axis where AutoMem and published competitors ran the same benchmark under the same neutral harness. AutoMem is #2, behind Hindsight. It scores 16.8 points above Honcho at 10M tokens; at 500K and 1M the two are too close to separate. LongMemEval-V2 is still tracked as a future surface.",
  },
];

export const benchmarkTimeline = [
  {
    date: "Feb 2026",
    title: "LongMemEval harness",
    summary: "Added the ICLR 2025 LongMemEval benchmark harness and Recall Quality Lab for data-driven recall work.",
  },
  {
    date: "Mar 2026",
    title: "LoCoMo and relationship engine",
    summary: "Added LoCoMo judge coverage, optimized the relationship taxonomy, and fixed benchmark evaluator bugs.",
  },
  {
    date: "Apr 2026",
    title: "Recall quality and judge reliability",
    summary: "Improved keyword-heavy recall and hardened LoCoMo judge runs against flaky rate limits.",
  },
  {
    date: "May 2026",
    title: "Full-run verification",
    summary: "Verified full LongMemEval and LoCoMo runs and promoted only publishable claims.",
  },
  {
    date: "Jun 2026",
    title: "Neutral AMB submission",
    summary:
      "Submitted to the neutral Agent Memory Benchmark — same answerer and judge as everyone else. A clear #2 on BEAM scaling, with the conversational-recall gap named openly.",
  },
  {
    date: "Oct 2026",
    title: "Fresh full rerun",
    summary: "Reran both internal benchmarks in full from newly ingested data. LongMemEval scored 85.40% (427/500).",
  },
  {
    date: "Nov 2026",
    title: "LoCoMo relabelled",
    summary: "Relabelled every internal LoCoMo score as a diagnostic, because the harness supplies the evidence itself.",
  },
];

export const publishedBenchmarkRows = [
  {
    system: "AutoMem",
    locomo: "85.1%",
    longMemEval: "74.4%",
    other: "AMB single-query",
    status: "neutral AMB run",
    note: "Scores from the neutral Agent Memory Benchmark run shown at the top of this page. AutoMem's own-harness runs are listed separately below.",
    sourceLabel: "AutoMem experiment log",
    sourceUrl: "https://github.com/verygoodplugins/automem/blob/main/benchmarks/EXPERIMENT_LOG.md",
  },
  {
    system: "Mem0 Cloud",
    locomo: "92.5%",
    longMemEval: "94.4%",
    other: "BEAM 64.1 / 48.6",
    status: "external reported",
    note: "Mem0 reports managed-platform results for LoCoMo, LongMemEval, and BEAM; their docs caution the cloud stack includes proprietary optimizations.",
    sourceLabel: "Mem0 research",
    sourceUrl: "https://mem0.ai/research",
  },
  {
    system: "Zep / Graphiti",
    locomo: "not reported",
    longMemEval: "71.2% (gpt-4o)",
    other: "63.8% (gpt-4o-mini)",
    status: "external reported",
    note: "Zep's paper reports LongMemEval accuracy and latency versus full-context baselines with GPT-4o-family models.",
    sourceLabel: "Zep paper",
    sourceUrl:
      "https://blog.getzep.com/content/files/2025/01/ZEP__USING_KNOWLEDGE_GRAPHS_TO_POWER_LLM_AGENT_MEMORY_2025011700.pdf",
  },
  {
    system: "Supermemory",
    locomo: "not reported",
    longMemEval: "81.6% (gpt-4o)",
    other: "LongMemEval-S",
    status: "external reported",
    note: "Supermemory reports LongMemEval-S category scores and compares against Zep and full-context baselines.",
    sourceLabel: "Supermemory research",
    sourceUrl: "https://supermemory.ai/research/",
  },
  {
    system: "Hindsight",
    locomo: "up to 89.61%",
    longMemEval: "91.4%",
    other: "scaled backbone",
    status: "external reported",
    note: "Hindsight benchmark materials report LongMemEval and LoCoMo improvements for a structured memory architecture.",
    sourceLabel: "Hindsight benchmarks",
    sourceUrl: "https://github.com/vectorize-io/hindsight-benchmarks",
  },
  {
    system: "Mastra Observational Memory",
    locomo: "not reported",
    longMemEval: "84.23% (gpt-4o); 94.87% (gpt-5-mini)",
    other: "LongMemEval-S",
    status: "external reported",
    note: "Mastra reports an open-source LongMemEval-S runner and shows model-dependent scores for Observational Memory.",
    sourceLabel: "Mastra research",
    sourceUrl: "https://mastra.ai/research/observational-memory",
  },
  {
    system: "Honcho",
    locomo: "89.9%",
    longMemEval: "90.4%; 92.6% (Gemini 3 Pro)",
    other: "LongMemEval-S / BEAM",
    status: "external reported",
    note: "Honcho reports LongMemEval-S, LoCoMo, and BEAM results while cautioning that some LongMemEval-S setups now fit in frontier context windows.",
    sourceLabel: "Honcho benchmark",
    sourceUrl: "https://plasticlabs.ai/blog/research/Benchmarking-Honcho",
  },
  {
    system: "Letta / MemGPT",
    locomo: "not published",
    longMemEval: "not published",
    other: "benchmark issue open",
    status: "no official standardized score found",
    note: "Letta has an open request for LOCOMO / MemBench / LongMemEval benchmark coverage; no official standardized score was found.",
    sourceLabel: "Letta benchmark issue",
    sourceUrl: "https://github.com/letta-ai/letta/issues/3115",
  },
  {
    system: "MemMachine",
    locomo: "91.69%",
    longMemEval: "not sourced here",
    other: "LoCoMo benchmark",
    status: "external reported",
    note: "MemMachine reports LoCoMo accuracy-efficiency results under its own optimized setup. LongMemEvalS is omitted until a non-removed public source supports the value.",
    sourceLabel: "MemMachine LoCoMo",
    sourceUrl:
      "https://memmachine.ai/blog/2025/12/memmachine-v0.2-delivers-top-scores-and-efficiency-on-locomo-benchmark/",
  },
  {
    system: "HydraDB",
    locomo: "not reported",
    longMemEval: "90.23%",
    other: "LongMemEval-S / Gemini 3 Pro",
    status: "external reported",
    note: "HydraDB reports LongMemEval-S category results against Supermemory, Zep, full-context, and memory-layer baselines.",
    sourceLabel: "HydraDB benchmark",
    sourceUrl: "https://benchmarks.hydradb.com/HydraDB.pdf",
  },
  {
    system: "Exabase M-1",
    locomo: "not reported",
    longMemEval: "96.4% top-50",
    other: "Gemini 3 Flash",
    status: "external reported",
    note: "Exabase reports a May 2026 LongMemEval run focused on retrieval quality with a smaller answer model and no question-specific prompt tuning.",
    sourceLabel: "Exabase research",
    sourceUrl: "https://exabase.io/research/exabase-achieves-state-of-the-art-on-longmemeval-benchmark",
  },
];

export function primaryPercent(score) {
  if (!score) return "n/a";
  const match = String(score).match(/\d+(?:\.\d+)?%/);
  return match?.[0] ?? "n/a";
}

export function formatGeneratedDate(value) {
  if (!value) return "Unknown";

  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(value));
}

export function statusTone(status) {
  if (status === "canonical") return "accent";
  if (status === "representative_canary" || status === "fresh_verification") return "secondary";
  return "muted";
}

export function sourceLabel(source) {
  if (!source) return "Source";
  if (source.includes("EXPERIMENT_LOG.md")) return "Experiment log";
  if (source.includes("fresh-verification.md")) return "Fresh verification notes";
  if (source.includes("automem-evals")) return "automem-evals";
  return source.split(";")[0];
}

export function artifactUrl(sourceRepo, path, ref = "main") {
  return `https://github.com/${sourceRepo}/blob/${ref}/${path}`;
}
