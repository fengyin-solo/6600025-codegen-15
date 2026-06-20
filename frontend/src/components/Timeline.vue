<script setup lang="ts">
import { ref, computed, nextTick, watch } from 'vue';
import { useCanBusStore } from '../store/canbus';
import type {
  TimelineEvent,
  TimelineEventType,
  AnomalyEvent,
  ManualMarkEvent,
  ExportEvent,
  CaptureStopEvent,
  DbcLoadEvent,
  ClearEvent
} from '../types';

const emit = defineEmits<{
  (e: 'selectFrame', frameId: string): void;
}>();

const store = useCanBusStore();
const scrollContainer = ref<HTMLDivElement | null>(null);
const showMarkDialog = ref(false);
const newMarkDescription = ref('');
const newMarkTags = ref('');
const newMarkColor = ref('#3B82F6');
const pendingMarkFrameId = ref<string | null>(null);

const MARK_COLOR_PALETTE = [
  { color: '#EF4444', name: '红色' },
  { color: '#F59E0B', name: '橙色' },
  { color: '#10B981', name: '绿色' },
  { color: '#3B82F6', name: '蓝色' },
  { color: '#8B5CF6', name: '紫色' },
  { color: '#EC4899', name: '粉色' }
];

const FILTER_CONFIG: Array<{
  type: TimelineEventType;
  label: string;
  color: string;
  bg: string;
  icon: string;
}> = [
  { type: 'capture_start', label: '开始捕获', color: 'text-green-400', bg: 'bg-green-500/15', icon: '▶' },
  { type: 'capture_stop', label: '停止捕获', color: 'text-red-400', bg: 'bg-red-500/15', icon: '■' },
  { type: 'anomaly', label: '异常事件', color: 'text-orange-400', bg: 'bg-orange-500/15', icon: '⚠' },
  { type: 'manual_mark', label: '人工标记', color: 'text-cyan-400', bg: 'bg-cyan-500/15', icon: '◆' },
  { type: 'export', label: '导出记录', color: 'text-purple-400', bg: 'bg-purple-500/15', icon: '↓' },
  { type: 'dbc_load', label: 'DBC加载', color: 'text-blue-400', bg: 'bg-blue-500/15', icon: '☰' },
  { type: 'clear', label: '清除操作', color: 'text-gray-400', bg: 'bg-gray-500/15', icon: '✕' }
];

function getFilterConfig(type: TimelineEventType) {
  return FILTER_CONFIG.find(f => f.type === type) ?? FILTER_CONFIG[0];
}

function formatTimestamp(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleTimeString('zh-CN', { hour12: false }) + '.' + d.getMilliseconds().toString().padStart(3, '0');
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  const sec = Math.floor(ms / 1000);
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}分${s}秒` : `${s}秒`;
}

const sessionInfo = computed(() => {
  const events = store.filteredTimelineEvents;
  const starts = events.filter(e => e.type === 'capture_start');
  const stops = events.filter(e => e.type === 'capture_stop');
  const totalFrames = stops.reduce((acc, e) => acc + (e as CaptureStopEvent).frameCount, 0);
  return {
    sessionCount: starts.length,
    stopCount: stops.length,
    totalFrames
  };
});

const anomalySummary = computed(() => {
  const anomalies = store.filteredTimelineEvents.filter(e => e.type === 'anomaly') as AnomalyEvent[];
  const severityCounts = { low: 0, medium: 0, high: 0, critical: 0 };
  const typeCounts: Record<string, number> = {};
  for (const a of anomalies) {
    severityCounts[a.severity]++;
    typeCounts[a.anomalyType] = (typeCounts[a.anomalyType] || 0) + 1;
  }
  return { total: anomalies.length, severityCounts, typeCounts };
});

function getSeverityStyle(severity: AnomalyEvent['severity']) {
  switch (severity) {
    case 'low': return { color: 'text-blue-400', bg: 'bg-blue-500/20', label: '低', border: 'border-blue-500/40' };
    case 'medium': return { color: 'text-yellow-400', bg: 'bg-yellow-500/20', label: '中', border: 'border-yellow-500/40' };
    case 'high': return { color: 'text-orange-400', bg: 'bg-orange-500/20', label: '高', border: 'border-orange-500/40' };
    case 'critical': return { color: 'text-red-400', bg: 'bg-red-500/20', label: '严重', border: 'border-red-500/40' };
  }
}

function getAnomalyTypeLabel(type: string): string {
  const labels: Record<string, string> = {
    bus_overload: '总线过载',
    signal_out_of_range: '信号越界',
    invalid_checksum: '校验和错误',
    timeout: '超时',
    error_frame: '错误帧'
  };
  return labels[type] || type;
}

function handleFrameClick(frameId?: string) {
  if (frameId) emit('selectFrame', frameId);
}

function openMarkDialog(frameId?: string) {
  pendingMarkFrameId.value = frameId ?? null;
  newMarkDescription.value = frameId ? `标记帧 ${frameId}` : '';
  newMarkTags.value = '';
  newMarkColor.value = MARK_COLOR_PALETTE[Math.floor(Math.random() * MARK_COLOR_PALETTE.length)].color;
  showMarkDialog.value = true;
}

function submitMark() {
  const desc = newMarkDescription.value.trim();
  if (!desc) return;
  const tags = newMarkTags.value.split(/[,，\s]+/).filter(Boolean);
  store.addManualMark(desc, {
    relatedFrameId: pendingMarkFrameId.value ?? undefined,
    color: newMarkColor.value,
    tags: tags.length ? tags : undefined
  });
  showMarkDialog.value = false;
  scrollToBottom();
}

function removeEvent(id: string) {
  store.removeTimelineEvent(id);
}

function scrollToBottom() {
  nextTick(() => {
    if (scrollContainer.value) {
      scrollContainer.value.scrollTop = scrollContainer.value.scrollHeight;
    }
  });
}

watch(
  () => store.filteredTimelineEvents.length,
  () => scrollToBottom()
);

function isAnomaly(e: TimelineEvent): e is AnomalyEvent { return e.type === 'anomaly'; }
function isManualMark(e: TimelineEvent): e is ManualMarkEvent { return e.type === 'manual_mark'; }
function isExport(e: TimelineEvent): e is ExportEvent { return e.type === 'export'; }
function isCaptureStop(e: TimelineEvent): e is CaptureStopEvent { return e.type === 'capture_stop'; }
function isDbcLoad(e: TimelineEvent): e is DbcLoadEvent { return e.type === 'dbc_load'; }
function isClear(e: TimelineEvent): e is ClearEvent { return e.type === 'clear'; }

const props = defineProps<{
  relatedFrameId?: string | null;
}>();
</script>

<template>
  <div class="flex flex-col h-full bg-gray-900">
    <div class="px-4 py-2.5 bg-gray-800 border-b border-gray-700 flex items-center justify-between shrink-0">
      <div class="flex items-center gap-2">
        <svg class="w-4 h-4 text-cyan-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        <h2 class="text-sm font-semibold text-gray-200">诊断时间轴</h2>
        <span class="text-xs text-gray-500">({{ store.filteredTimelineEvents.length }} 条)</span>
      </div>
      <button
        @click="openMarkDialog(props.relatedFrameId ?? undefined)"
        class="px-2.5 py-1 bg-cyan-600 hover:bg-cyan-500 text-white text-xs rounded font-medium transition-colors flex items-center gap-1"
      >
        <span class="text-base leading-none">+</span>标记
      </button>
    </div>

    <div class="px-3 py-2 bg-gray-800/50 border-b border-gray-700 shrink-0">
      <div class="flex flex-wrap gap-1.5 items-center">
        <button
          v-for="f in FILTER_CONFIG"
          :key="f.type"
          @click="store.toggleTimelineFilter(f.type)"
          class="px-2 py-0.5 rounded text-xs font-medium transition-all border flex items-center gap-1"
          :class="store.activeFilters.has(f.type)
            ? `${f.bg} ${f.color} border-current`
            : 'bg-gray-700/40 text-gray-500 border-gray-700 hover:text-gray-300'"
        >
          <span>{{ f.icon }}</span>
          <span>{{ f.label }}</span>
          <span class="opacity-60">({{ store.timelineStats[f.type] || 0 }})</span>
        </button>
        <button
          v-if="store.activeFilters.size > 0"
          @click="store.clearTimelineFilters()"
          class="px-2 py-0.5 rounded text-xs bg-gray-700 text-gray-400 hover:text-white hover:bg-gray-600 transition-colors"
        >
          重置筛选
        </button>
      </div>
    </div>

    <div class="px-3 py-2 bg-gray-800/30 border-b border-gray-700 shrink-0">
      <div class="grid grid-cols-4 gap-2 text-center">
        <div class="bg-gray-800/50 rounded px-2 py-1.5">
          <div class="text-lg font-bold text-green-400 leading-tight">{{ sessionInfo.sessionCount }}</div>
          <div class="text-[10px] text-gray-500 mt-0.5">捕获会话</div>
        </div>
        <div class="bg-gray-800/50 rounded px-2 py-1.5">
          <div class="text-lg font-bold text-cyan-400 leading-tight">{{ sessionInfo.totalFrames }}</div>
          <div class="text-[10px] text-gray-500 mt-0.5">捕获总帧数</div>
        </div>
        <div class="bg-gray-800/50 rounded px-2 py-1.5">
          <div class="text-lg font-bold text-orange-400 leading-tight">{{ anomalySummary.total }}</div>
          <div class="text-[10px] text-gray-500 mt-0.5">异常事件</div>
        </div>
        <div class="bg-gray-800/50 rounded px-2 py-1.5">
          <div class="text-lg font-bold text-purple-400 leading-tight">{{ store.timelineStats.manual_mark || 0 }}</div>
          <div class="text-[10px] text-gray-500 mt-0.5">人工标记</div>
        </div>
      </div>

      <div v-if="anomalySummary.total > 0" class="mt-2 flex flex-wrap gap-1.5">
        <span
          v-for="(c, key) in anomalySummary.severityCounts"
          :key="key"
          v-show="c > 0"
          class="px-1.5 py-0.5 rounded text-[10px] font-medium border"
          :class="getSeverityStyle(key as AnomalyEvent['severity']).bg + ' ' +
                 getSeverityStyle(key as AnomalyEvent['severity']).color + ' ' +
                 getSeverityStyle(key as AnomalyEvent['severity']).border"
        >
          {{ getSeverityStyle(key as AnomalyEvent['severity']).label }}: {{ c }}
        </span>
      </div>
    </div>

    <div ref="scrollContainer" class="flex-1 overflow-auto px-2 py-3">
      <div v-if="store.filteredTimelineEvents.length === 0" class="flex flex-col items-center justify-center h-full text-gray-500 px-4">
        <svg class="w-16 h-16 mb-3 opacity-30" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        <p class="text-sm">暂无事件记录</p>
        <p class="text-xs mt-1">开始捕获 CAN 数据，时间轴将自动记录事件</p>
      </div>

      <div v-else class="relative pl-6">
        <div class="absolute left-2.5 top-1 bottom-1 w-px bg-gradient-to-b from-green-600/60 via-cyan-600/60 to-red-600/60"></div>

        <div
          v-for="(event, idx) in store.filteredTimelineEvents"
          :key="event.id"
          class="relative mb-3 group"
        >
          <div
            class="absolute -left-[18px] top-2 w-4 h-4 rounded-full border-2 flex items-center justify-center z-10 shrink-0"
            :class="[
              getFilterConfig(event.type).bg,
              'border-' + getFilterConfig(event.type).color.replace('text-', '')
            ]"
            :style="{
              backgroundColor: isManualMark(event) ? event.color + '25' : undefined,
              borderColor: isManualMark(event) ? event.color : undefined
            }"
          >
            <span
              class="text-[9px] font-bold leading-none"
              :class="getFilterConfig(event.type).color"
              :style="{ color: isManualMark(event) ? event.color : undefined }"
            >{{ getFilterConfig(event.type).icon }}</span>
          </div>

          <div
            class="rounded-lg border overflow-hidden transition-all"
            :class="[
              getFilterConfig(event.type).bg,
              'border-gray-700 hover:border-gray-600'
            ]"
            :style="{ borderLeftWidth: '3px', borderLeftColor: isManualMark(event) ? event.color : undefined }"
          >
            <div class="px-3 py-2">
              <div class="flex items-start justify-between gap-2">
                <div class="flex-1 min-w-0">
                  <div class="flex items-center gap-2 mb-0.5 flex-wrap">
                    <span
                      class="text-xs font-semibold px-1.5 py-0.5 rounded"
                      :class="getFilterConfig(event.type).color + ' ' + getFilterConfig(event.type).bg"
                      :style="{ color: isManualMark(event) ? event.color : undefined, backgroundColor: isManualMark(event) ? event.color + '20' : undefined }"
                    >
                      {{ getFilterConfig(event.type).label }}
                    </span>

                    <span v-if="isAnomaly(event)"
                      class="text-[10px] font-bold px-1.5 py-0.5 rounded border"
                      :class="getSeverityStyle(event.severity).color + ' ' +
                             getSeverityStyle(event.severity).bg + ' ' +
                             getSeverityStyle(event.severity).border"
                    >
                      {{ getSeverityStyle(event.severity).label }}危
                      · {{ getAnomalyTypeLabel(event.anomalyType) }}
                    </span>

                    <span v-if="isManualMark(event) && event.author"
                      class="text-[10px] text-gray-400 flex items-center gap-1"
                    >
                      <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                      </svg>
                      {{ event.author }}
                    </span>
                  </div>

                  <p class="text-sm text-gray-200 leading-relaxed mt-1 break-words">
                    {{ event.description }}
                  </p>

                  <div v-if="isManualMark(event) && event.tags && event.tags.length" class="flex flex-wrap gap-1 mt-1.5">
                    <span
                      v-for="tag in event.tags"
                      :key="tag"
                      class="text-[10px] px-1.5 py-0.5 rounded-full text-gray-300 border border-gray-600"
                    >#{{ tag }}</span>
                  </div>
                </div>

                <button
                  @click.stop="removeEvent(event.id)"
                  class="opacity-0 group-hover:opacity-100 transition-opacity text-gray-500 hover:text-red-400 p-1 shrink-0 -mr-1"
                  title="删除此事件"
                >
                  <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                  </svg>
                </button>
              </div>

              <div class="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 pt-2 border-t border-gray-700/50 text-[11px] text-gray-500">
                <span class="flex items-center gap-1">
                  <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  {{ formatTimestamp(event.timestamp) }}
                </span>

                <button
                  v-if="event.type === 'anomaly' || event.type === 'manual_mark'"
                  @click="handleFrameClick((event as AnomalyEvent | ManualMarkEvent).relatedFrameId)"
                  v-show="(event as AnomalyEvent | ManualMarkEvent).relatedFrameId"
                  class="text-cyan-500 hover:text-cyan-300 underline underline-offset-1"
                >
                  定位帧 #{{ (event as AnomalyEvent | ManualMarkEvent).relatedFrameId }}
                </button>

                <span v-if="isCaptureStop(event)" class="text-green-400/80">
                  {{ event.frameCount }} 帧
                </span>

                <span v-if="isExport(event)" class="text-purple-400/80">
                  {{ event.recordCount }} 条 · {{ event.fileName }}
                </span>

                <span v-if="isDbcLoad(event)" class="text-blue-400/80">
                  {{ event.messageCount }} 条消息
                </span>

                <span v-if="isClear(event)" class="text-gray-400/80">
                  清 {{ event.clearedFrameCount }}帧 / {{ event.clearedEventCount }}事件
                </span>
              </div>

              <div v-if="isAnomaly(event) && Object.keys(event.details).length" class="mt-2 p-2 rounded bg-gray-900/40 border border-gray-700/40">
                <div class="text-[10px] text-gray-500 mb-1 font-medium">异常详情</div>
                <div class="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[11px]">
                  <div v-for="(val, key) in event.details" :key="String(key)" class="flex justify-between">
                    <span class="text-gray-500">{{ key }}:</span>
                    <span class="text-gray-300 font-mono">{{ typeof val === 'object' ? JSON.stringify(val) : String(val) }}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="absolute -left-[18px] bottom-0 w-4 h-4 rounded-full border-2 border-gray-600 bg-gray-800 flex items-center justify-center z-10">
          <div class="w-1.5 h-1.5 rounded-full bg-gray-600 animate-pulse"></div>
        </div>
      </div>
    </div>

    <Teleport to="body">
      <div
        v-if="showMarkDialog"
        class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
        @click.self="showMarkDialog = false"
      >
        <div class="bg-gray-800 border border-gray-700 rounded-xl shadow-2xl w-[420px] max-w-[90vw] overflow-hidden">
          <div class="px-5 py-3 border-b border-gray-700 flex items-center justify-between">
            <h3 class="font-semibold text-gray-100">添加人工标记</h3>
            <button @click="showMarkDialog = false" class="text-gray-500 hover:text-gray-300">
              <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
          <div class="p-5 space-y-4">
            <div>
              <label class="block text-xs font-medium text-gray-400 mb-1.5">标记描述 *</label>
              <textarea
                v-model="newMarkDescription"
                rows="3"
                placeholder="描述此标记的原因或观察到的现象..."
                class="w-full px-3 py-2 bg-gray-900 border border-gray-600 rounded-lg text-gray-100 text-sm placeholder-gray-500 focus:outline-none focus:border-cyan-500 resize-none"
              ></textarea>
            </div>
            <div>
              <label class="block text-xs font-medium text-gray-400 mb-1.5">标签 (用逗号分隔)</label>
              <input
                v-model="newMarkTags"
                type="text"
                placeholder="例如: 异常,需排查,测试A"
                class="w-full px-3 py-2 bg-gray-900 border border-gray-600 rounded-lg text-gray-100 text-sm placeholder-gray-500 focus:outline-none focus:border-cyan-500"
              />
            </div>
            <div>
              <label class="block text-xs font-medium text-gray-400 mb-2">标记颜色</label>
              <div class="flex gap-2">
                <button
                  v-for="c in MARK_COLOR_PALETTE"
                  :key="c.color"
                  @click="newMarkColor = c.color"
                  class="w-8 h-8 rounded-lg border-2 transition-all flex items-center justify-center"
                  :class="newMarkColor === c.color ? 'scale-110 border-white shadow-lg' : 'border-transparent hover:scale-105'"
                  :style="{ backgroundColor: c.color }"
                  :title="c.name"
                >
                  <svg v-if="newMarkColor === c.color" class="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M5 13l4 4L19 7" />
                  </svg>
                </button>
              </div>
            </div>
            <div v-if="pendingMarkFrameId" class="flex items-center gap-2 p-2.5 rounded-lg bg-cyan-500/10 border border-cyan-500/30">
              <svg class="w-4 h-4 text-cyan-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
              </svg>
              <span class="text-xs text-cyan-300">将关联到帧: <span class="font-mono font-bold">{{ pendingMarkFrameId }}</span></span>
            </div>
          </div>
          <div class="px-5 py-3 border-t border-gray-700 bg-gray-800/50 flex justify-end gap-2">
            <button
              @click="showMarkDialog = false"
              class="px-4 py-1.5 text-sm rounded-lg bg-gray-700 hover:bg-gray-600 text-gray-200 transition-colors"
            >取消</button>
            <button
              @click="submitMark"
              :disabled="!newMarkDescription.trim()"
              class="px-4 py-1.5 text-sm rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >确认标记</button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>
