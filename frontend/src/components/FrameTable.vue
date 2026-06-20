<script setup lang="ts">
import { ref, computed, watch, nextTick } from 'vue';
import { useCanBusStore } from '../store/canbus';
import type { AnomalyEvent, ManualMarkEvent } from '../types';

const props = defineProps<{
  highlightFrameId?: string | null;
}>();

const emit = defineEmits<{
  (e: 'frame-selected', frameId: string | null): void;
}>();

defineExpose({
  selectFrame,
  scrollToFrame
});

const store = useCanBusStore();
const selectedFrameId = ref<string | null>(null);
const tableBodyRef = ref<HTMLDivElement | null>(null);
const rowRefs = ref<Map<string, HTMLTableRowElement>>(new Map());
const showMarkDialog = ref(false);
const markTargetFrameId = ref<string | null>(null);
const markDescription = ref('');
const markTags = ref('');
const markColor = ref('#3B82F6');
const contextMenu = ref<{ x: number; y: number; frameId: string } | null>(null);

const MARK_COLORS = [
  { color: '#EF4444', name: '红' },
  { color: '#F59E0B', name: '橙' },
  { color: '#10B981', name: '绿' },
  { color: '#3B82F6', name: '蓝' },
  { color: '#8B5CF6', name: '紫' },
  { color: '#EC4899', name: '粉' }
];

const frameAnomalyMap = computed(() => {
  const map = new Map<string, AnomalyEvent[]>();
  for (const evt of store.timelineEvents) {
    if (evt.type === 'anomaly' && (evt as AnomalyEvent).relatedFrameId) {
      const fid = (evt as AnomalyEvent).relatedFrameId!;
      if (!map.has(fid)) map.set(fid, []);
      map.get(fid)!.push(evt as AnomalyEvent);
    }
  }
  return map;
});

const frameMarkMap = computed(() => {
  const map = new Map<string, ManualMarkEvent[]>();
  for (const evt of store.timelineEvents) {
    if (evt.type === 'manual_mark' && (evt as ManualMarkEvent).relatedFrameId) {
      const fid = (evt as ManualMarkEvent).relatedFrameId!;
      if (!map.has(fid)) map.set(fid, []);
      map.get(fid)!.push(evt as ManualMarkEvent);
    }
  }
  return map;
});

const selectedFrame = computed(() => {
  if (!selectedFrameId.value) return null;
  return store.frames.find(f => f.id === selectedFrameId.value) || null;
});

function selectFrame(id: string) {
  selectedFrameId.value = selectedFrameId.value === id ? null : id;
  emit('frame-selected', selectedFrameId.value);
}

function setRowRef(el: HTMLTableRowElement | null, id: string) {
  if (el) rowRefs.value.set(id, el);
  else rowRefs.value.delete(id);
}

function scrollToFrame(frameId: string) {
  nextTick(() => {
    const row = rowRefs.value.get(frameId);
    if (row && tableBodyRef.value) {
      const container = tableBodyRef.value;
      const rowRect = row.getBoundingClientRect();
      const containerRect = container.getBoundingClientRect();
      const topOffset = row.offsetTop - container.offsetTop - container.clientHeight / 2 + row.clientHeight / 2;
      container.scrollTo({ top: Math.max(0, topOffset), behavior: 'smooth' });
      selectedFrameId.value = frameId;
      emit('frame-selected', frameId);
    }
  });
}

function formatTimestamp(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleTimeString('zh-CN', { hour12: false }) + '.' + d.getMilliseconds().toString().padStart(3, '0');
}

function formatHexId(id: number): string {
  return '0x' + id.toString(16).toUpperCase().padStart(3, '0');
}

function getSignalPercent(name: string, value: number): number {
  const ranges: Record<string, { min: number; max: number }> = {
    EngineRPM: { min: 0, max: 16383 },
    VehicleSpeed: { min: 0, max: 255 },
    CoolantTemp: { min: -40, max: 215 },
    ThrottlePosition: { min: 0, max: 100 },
    EngineLoad: { min: 0, max: 100 }
  };
  const range = ranges[name];
  if (!range) return 50;
  return Math.max(0, Math.min(100, ((value - range.min) / (range.max - range.min)) * 100));
}

function getSignalColor(name: string): string {
  const colors: Record<string, string> = {
    EngineRPM: 'bg-blue-500',
    VehicleSpeed: 'bg-green-500',
    CoolantTemp: 'bg-red-500',
    ThrottlePosition: 'bg-yellow-500',
    EngineLoad: 'bg-purple-500'
  };
  return colors[name] || 'bg-cyan-500';
}

function getSignalUnit(name: string): string {
  const units: Record<string, string> = {
    EngineRPM: 'rpm',
    VehicleSpeed: 'km/h',
    CoolantTemp: '°C',
    ThrottlePosition: '%',
    EngineLoad: '%'
  };
  return units[name] || '';
}

function getSeverityBadge(severity: AnomalyEvent['severity']) {
  switch (severity) {
    case 'low': return 'bg-blue-500/25 text-blue-300 border-blue-500/40';
    case 'medium': return 'bg-yellow-500/25 text-yellow-300 border-yellow-500/40';
    case 'high': return 'bg-orange-500/25 text-orange-300 border-orange-500/40';
    case 'critical': return 'bg-red-500/25 text-red-300 border-red-500/40 animate-pulse';
  }
}

function openMarkDialog(frameId: string) {
  markTargetFrameId.value = frameId;
  markDescription.value = `标记帧 ${frameId}`;
  markTags.value = '';
  markColor.value = MARK_COLORS[Math.floor(Math.random() * MARK_COLORS.length)].color;
  showMarkDialog.value = true;
  contextMenu.value = null;
}

function submitMark() {
  const desc = markDescription.value.trim();
  if (!desc || !markTargetFrameId.value) return;
  const tags = markTags.value.split(/[,，\s]+/).filter(Boolean);
  store.addManualMark(desc, {
    relatedFrameId: markTargetFrameId.value,
    color: markColor.value,
    tags: tags.length ? tags : undefined
  });
  showMarkDialog.value = false;
}

function handleRowContextMenu(e: MouseEvent, frameId: string) {
  e.preventDefault();
  contextMenu.value = {
    x: Math.min(e.clientX, window.innerWidth - 180),
    y: Math.min(e.clientY, window.innerHeight - 140),
    frameId
  };
}

function closeContextMenu() {
  contextMenu.value = null;
}

watch(
  () => props.highlightFrameId,
  (id) => {
    if (id && id !== selectedFrameId.value) {
      scrollToFrame(id);
    }
  }
);
</script>

<template>
  <div class="flex flex-col h-full" @click="closeContextMenu">
    <div class="flex items-center gap-4 px-4 py-2 bg-gray-800 border-b border-gray-700 text-sm">
      <div class="flex items-center gap-1">
        <span class="text-gray-400">总帧数:</span>
        <span class="text-cyan-400 font-mono font-bold">{{ store.busStats.totalFrames }}</span>
      </div>
      <div class="flex items-center gap-1">
        <span class="text-gray-400">RX:</span>
        <span class="text-green-400 font-mono font-bold">{{ store.busStats.rxCount }}</span>
      </div>
      <div class="flex items-center gap-1">
        <span class="text-gray-400">TX:</span>
        <span class="text-blue-400 font-mono font-bold">{{ store.busStats.txCount }}</span>
      </div>
      <div class="flex items-center gap-1">
        <span class="text-gray-400">总线负载:</span>
        <span
          class="font-mono font-bold"
          :class="store.busStats.busLoad > 65 ? 'text-red-400' : store.busStats.busLoad > 45 ? 'text-yellow-400' : 'text-green-400'"
        >{{ store.busLoadPercent }}%</span>
      </div>
      <div v-if="store.timelineStats.anomaly" class="flex items-center gap-1 ml-auto">
        <svg class="w-3.5 h-3.5 text-orange-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
        </svg>
        <span class="text-orange-400 font-mono text-xs">异常帧 {{ store.timelineStats.anomaly }}</span>
      </div>
    </div>

    <div class="px-4 py-2 bg-gray-800 border-b border-gray-700">
      <input
        v-model="store.filterText"
        type="text"
        placeholder="搜索 CAN ID 或信号名称..."
        class="w-full px-3 py-1.5 bg-gray-900 border border-gray-600 rounded text-gray-100 text-sm placeholder-gray-500 focus:outline-none focus:border-cyan-500"
      />
    </div>

    <div ref="tableBodyRef" class="flex-1 overflow-auto" @scroll="closeContextMenu">
      <table class="w-full text-sm font-mono">
        <thead class="sticky top-0 bg-gray-800 z-10">
          <tr class="text-gray-400 text-left">
            <th class="px-3 py-2 font-medium w-10"></th>
            <th class="px-3 py-2 font-medium">时间戳</th>
            <th class="px-3 py-2 font-medium w-12">方向</th>
            <th class="px-3 py-2 font-medium w-20">CAN ID</th>
            <th class="px-3 py-2 font-medium w-10">DLC</th>
            <th class="px-3 py-2 font-medium">数据 (Hex)</th>
            <th class="px-3 py-2 font-medium">解码信号</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="frame in store.filteredFrames"
            :key="frame.id"
            :ref="(el) => setRowRef(el as HTMLTableRowElement | null, frame.id)"
            @click="selectFrame(frame.id)"
            @contextmenu="(e) => handleRowContextMenu(e, frame.id)"
            class="border-b border-gray-800 cursor-pointer transition-colors relative"
            :class="[
              selectedFrameId === frame.id
                ? 'bg-cyan-900/30 border-l-2 border-l-cyan-500'
                : highlightFrameId === frame.id
                  ? 'bg-yellow-900/20 border-l-2 border-l-yellow-500 hover:bg-yellow-900/30'
                  : 'hover:bg-gray-800/50',
              frameAnomalyMap.has(frame.id) ? 'bg-orange-900/10' : ''
            ]"
          >
            <td class="px-1.5 py-1.5 align-top">
              <div class="flex flex-col gap-1 items-center pt-1">
                <div
                  v-if="frameAnomalyMap.has(frame.id)"
                  class="w-3 h-3 rounded-full flex items-center justify-center cursor-help"
                  :title="frameAnomalyMap.get(frame.id)!.map(a => a.description).join('\n')"
                >
                  <svg class="w-3 h-3 text-orange-400" fill="currentColor" viewBox="0 0 20 20">
                    <path fill-rule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clip-rule="evenodd" />
                  </svg>
                </div>
                <div
                  v-for="mark in frameMarkMap.get(frame.id) || []"
                  :key="mark.id"
                  class="w-3 h-3 rounded-sm cursor-help shadow-sm"
                  :style="{ backgroundColor: mark.color }"
                  :title="`[${mark.author}] ${mark.description}${mark.tags?.length ? '\n标签: ' + mark.tags.join(', ') : ''}`"
                ></div>
              </div>
            </td>
            <td class="px-3 py-1.5 text-gray-300 whitespace-nowrap align-top">{{ formatTimestamp(frame.timestamp) }}</td>
            <td class="px-3 py-1.5 align-top">
              <span
                class="px-1.5 py-0.5 rounded text-xs font-bold"
                :class="frame.direction === 'RX' ? 'bg-green-900/50 text-green-400' : 'bg-blue-900/50 text-blue-400'"
              >
                {{ frame.direction }}
              </span>
            </td>
            <td class="px-3 py-1.5 text-cyan-400 font-bold align-top">{{ formatHexId(frame.arbitrationId) }}</td>
            <td class="px-3 py-1.5 text-gray-400 align-top">{{ frame.dlc }}</td>
            <td class="px-3 py-1.5 text-gray-300 whitespace-nowrap align-top">{{ frame.data }}</td>
            <td class="px-3 py-1.5 text-gray-400 align-top">
              <span v-for="(val, key) in frame.decoded" :key="String(key)" class="inline-block mr-2">
                <span class="text-gray-500">{{ key }}:</span>
                <span class="text-yellow-300">{{ typeof val === 'number' ? val.toFixed(1) : val }}</span>
              </span>
              <div v-if="frameAnomalyMap.has(frame.id)" class="mt-1 flex flex-wrap gap-1">
                <span
                  v-for="a in frameAnomalyMap.get(frame.id)!"
                  :key="a.id"
                  class="px-1 py-0.5 rounded text-[10px] border"
                  :class="getSeverityBadge(a.severity)"
                >
                  {{ a.description }}
                </span>
              </div>
            </td>
          </tr>
          <tr v-if="store.filteredFrames.length === 0">
            <td colspan="7" class="px-3 py-8 text-center text-gray-500">
              暂无数据 — 点击"开始捕获"以模拟接收CAN帧
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div
      v-if="selectedFrame"
      class="border-t border-gray-700 p-4 shrink-0"
      style="background-color: #1a2234;"
    >
      <div class="flex items-start justify-between gap-4 mb-3">
        <div>
          <h3 class="text-sm font-semibold text-gray-300">
            帧详情 — {{ formatHexId(selectedFrame.arbitrationId) }}
            <span class="text-gray-500 font-normal ml-2">{{ selectedFrame.id }}</span>
          </h3>
          <div v-if="frameAnomalyMap.has(selectedFrame.id)" class="mt-1 flex flex-wrap gap-1">
            <span
              v-for="a in frameAnomalyMap.get(selectedFrame.id)!"
              :key="a.id"
              class="px-1.5 py-0.5 rounded text-[10px] font-medium border"
              :class="getSeverityBadge(a.severity)"
            >⚠ {{ a.description }}</span>
          </div>
        </div>
        <button
          @click="openMarkDialog(selectedFrame.id)"
          class="px-2.5 py-1 bg-cyan-600 hover:bg-cyan-500 text-white text-xs rounded font-medium transition-colors shrink-0 flex items-center gap-1"
        >
          <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
          </svg>
          标记此帧
        </button>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div
          v-for="(value, name) in selectedFrame.decoded"
          :key="String(name)"
          class="bg-gray-800 rounded-lg p-3"
        >
          <div class="flex justify-between items-center mb-1.5">
            <span class="text-sm text-gray-400">{{ name }}</span>
            <span class="text-sm font-bold text-gray-100">
              {{ typeof value === 'number' ? value.toFixed(1) : value }} {{ getSignalUnit(String(name)) }}
            </span>
          </div>
          <div class="w-full bg-gray-700 rounded-full h-2">
            <div
              class="h-2 rounded-full transition-all duration-300"
              :class="getSignalColor(String(name))"
              :style="{ width: getSignalPercent(String(name), value as number) + '%' }"
            ></div>
          </div>
        </div>
      </div>
      <div v-if="Object.keys(selectedFrame.decoded).length === 0" class="text-gray-500 text-sm">
        无DBC定义 — 无法解码此帧信号
      </div>

      <div v-if="frameMarkMap.has(selectedFrame.id)" class="mt-3 pt-3 border-t border-gray-700/60">
        <div class="text-xs font-medium text-gray-400 mb-2">关联标记</div>
        <div class="space-y-1.5">
          <div
            v-for="mark in frameMarkMap.get(selectedFrame.id)!"
            :key="mark.id"
            class="flex items-start gap-2 px-2.5 py-1.5 rounded-lg bg-gray-800/80 border"
            :style="{ borderLeftWidth: '3px', borderLeftColor: mark.color }"
          >
            <span class="text-xs text-gray-500 shrink-0 pt-0.5">{{ formatTimestamp(mark.timestamp) }}</span>
            <span class="text-xs text-gray-300 flex-1">
              <span class="text-gray-500">[{{ mark.author }}]</span>
              {{ mark.description }}
            </span>
            <span v-if="mark.tags?.length" class="flex gap-1 shrink-0">
              <span v-for="t in mark.tags" :key="t" class="text-[10px] px-1 py-0.5 rounded-full bg-gray-700 text-gray-400">#{{ t }}</span>
            </span>
          </div>
        </div>
      </div>
    </div>

    <Teleport to="body">
      <div
        v-if="contextMenu"
        class="fixed z-50 bg-gray-800 border border-gray-600 rounded-lg shadow-2xl py-1 w-44 text-sm"
        :style="{ left: contextMenu.x + 'px', top: contextMenu.y + 'px' }"
        @click.stop
      >
        <button
          @click="selectFrame(contextMenu.frameId)"
          class="w-full px-3 py-1.5 text-left text-gray-200 hover:bg-gray-700 flex items-center gap-2"
        >
          <svg class="w-3.5 h-3.5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
          </svg>
          查看详情
        </button>
        <button
          @click="openMarkDialog(contextMenu.frameId)"
          class="w-full px-3 py-1.5 text-left text-gray-200 hover:bg-gray-700 flex items-center gap-2"
        >
          <svg class="w-3.5 h-3.5 text-cyan-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
          </svg>
          标记此帧
        </button>
        <div class="border-t border-gray-700 my-1"></div>
        <div
          class="px-3 py-1 text-[10px] text-gray-500 font-mono"
        >ID: {{ contextMenu.frameId }}</div>
      </div>

      <div
        v-if="showMarkDialog"
        class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
        @click.self="showMarkDialog = false"
      >
        <div class="bg-gray-800 border border-gray-700 rounded-xl shadow-2xl w-[420px] max-w-[90vw] overflow-hidden">
          <div class="px-5 py-3 border-b border-gray-700 flex items-center justify-between">
            <h3 class="font-semibold text-gray-100">标记数据帧</h3>
            <button @click="showMarkDialog = false" class="text-gray-500 hover:text-gray-300">
              <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
          <div class="p-5 space-y-4">
            <div class="flex items-center gap-2 p-2.5 rounded-lg bg-cyan-500/10 border border-cyan-500/30">
              <svg class="w-4 h-4 text-cyan-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
              </svg>
              <span class="text-xs text-cyan-300">正在标记帧: <span class="font-mono font-bold">{{ markTargetFrameId }}</span></span>
            </div>
            <div>
              <label class="block text-xs font-medium text-gray-400 mb-1.5">标记描述 *</label>
              <textarea
                v-model="markDescription"
                rows="3"
                placeholder="描述此标记的原因或观察到的现象..."
                class="w-full px-3 py-2 bg-gray-900 border border-gray-600 rounded-lg text-gray-100 text-sm placeholder-gray-500 focus:outline-none focus:border-cyan-500 resize-none"
              ></textarea>
            </div>
            <div>
              <label class="block text-xs font-medium text-gray-400 mb-1.5">标签 (用逗号分隔)</label>
              <input
                v-model="markTags"
                type="text"
                placeholder="例如: 异常,需排查,测试A"
                class="w-full px-3 py-2 bg-gray-900 border border-gray-600 rounded-lg text-gray-100 text-sm placeholder-gray-500 focus:outline-none focus:border-cyan-500"
              />
            </div>
            <div>
              <label class="block text-xs font-medium text-gray-400 mb-2">标记颜色</label>
              <div class="flex gap-2">
                <button
                  v-for="c in MARK_COLORS"
                  :key="c.color"
                  @click="markColor = c.color"
                  class="w-9 h-9 rounded-lg border-2 transition-all flex items-center justify-center"
                  :class="markColor === c.color ? 'scale-110 border-white shadow-lg' : 'border-transparent hover:scale-105'"
                  :style="{ backgroundColor: c.color }"
                  :title="c.name"
                >
                  <svg v-if="markColor === c.color" class="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M5 13l4 4L19 7" />
                  </svg>
                </button>
              </div>
            </div>
          </div>
          <div class="px-5 py-3 border-t border-gray-700 bg-gray-800/50 flex justify-end gap-2">
            <button
              @click="showMarkDialog = false"
              class="px-4 py-1.5 text-sm rounded-lg bg-gray-700 hover:bg-gray-600 text-gray-200 transition-colors"
            >取消</button>
            <button
              @click="submitMark"
              :disabled="!markDescription.trim()"
              class="px-4 py-1.5 text-sm rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >确认标记</button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>
