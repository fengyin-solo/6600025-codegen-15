<script setup lang="ts">
import { ref, watch, nextTick } from 'vue';
import { useCanBusStore } from './store/canbus';
import FrameTable from './components/FrameTable.vue';
import SignalChart from './components/SignalChart.vue';
import Timeline from './components/Timeline.vue';

const store = useCanBusStore();
const selectedFrameId = ref<string | null>(null);
const frameTableRef = ref<InstanceType<typeof FrameTable> | null>(null);

function handleLoadDbc() {
  store.loadMockDbc();
}

function handleExport() {
  const csv = store.exportFrames();
  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const fileName = `can_frames_${Date.now()}.csv`;
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
  store.logExport('csv', fileName, store.frames.length);
}

function handleTimelineSelectFrame(frameId: string) {
  selectedFrameId.value = frameId;
  frameTableRef.value?.scrollToFrame?.(frameId);
  frameTableRef.value?.selectFrame?.(frameId);
}

function handleFrameSelected(frameId: string | null) {
  selectedFrameId.value = frameId;
}
</script>

<template>
  <div class="h-screen flex flex-col bg-gray-900 text-gray-100 overflow-hidden">
    <header class="flex items-center justify-between px-6 py-3 bg-gray-800 border-b border-gray-700 shrink-0">
      <div class="flex items-center gap-3">
        <div class="w-8 h-8 bg-cyan-600 rounded-lg flex items-center justify-center">
          <svg class="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 3v2m6-2v2M9 19v2m6-2v2M5 9H3m2 6H3m18-6h-2m2 6h-2M7 19h10a2 2 0 002-2V7a2 2 0 00-2-2H7a2 2 0 00-2 2v10a2 2 0 002 2zM9 9h6v6H9V9z" />
          </svg>
        </div>
        <div>
          <h1 class="text-lg font-bold text-gray-100">CAN 总线数据帧解析与诊断仪</h1>
          <div class="flex items-center gap-3 text-xs mt-0.5">
            <span
              class="px-1.5 py-0.5 rounded text-[10px] font-medium"
              :class="store.isCapturing ? 'bg-green-500/20 text-green-400' : 'bg-gray-700 text-gray-500'"
            >
              {{ store.isCapturing ? '● 捕获中' : '○ 已停止' }}
            </span>
            <span class="text-gray-500">异常: <span :class="store.timelineStats.anomaly ? 'text-orange-400 font-bold' : 'text-gray-400'">{{ store.timelineStats.anomaly || 0 }}</span></span>
            <span class="text-gray-500">标记: <span class="text-cyan-400 font-bold">{{ store.timelineStats.manual_mark || 0 }}</span></span>
            <span class="text-gray-500">DBC: <span class="text-blue-400 font-bold">{{ store.dbcMessages.size }}</span> 条</span>
          </div>
        </div>
      </div>

      <div class="flex items-center gap-2">
        <button
          @click="handleLoadDbc"
          class="px-3 py-1.5 bg-gray-700 hover:bg-gray-600 text-gray-200 text-sm rounded transition-colors border border-gray-600"
        >
          加载DBC
        </button>
        <button
          @click="store.isCapturing ? store.stopCapture() : store.startCapture()"
          class="px-3 py-1.5 text-sm rounded transition-colors font-medium flex items-center gap-1.5"
          :class="store.isCapturing
            ? 'bg-red-600 hover:bg-red-700 text-white'
            : 'bg-green-600 hover:bg-green-700 text-white'"
        >
          <span class="w-2 h-2 rounded-full animate-pulse" :class="store.isCapturing ? 'bg-white' : ''"></span>
          {{ store.isCapturing ? '停止捕获' : '开始捕获' }}
        </button>
        <button
          @click="store.clearFrames()"
          class="px-3 py-1.5 bg-gray-700 hover:bg-gray-600 text-gray-200 text-sm rounded transition-colors border border-gray-600"
        >
          清除
        </button>
        <button
          @click="handleExport"
          class="px-3 py-1.5 bg-gray-700 hover:bg-gray-600 text-gray-200 text-sm rounded transition-colors border border-gray-600 flex items-center gap-1.5"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
          </svg>
          导出CSV
        </button>
      </div>
    </header>

    <main class="flex-1 flex overflow-hidden">
      <div class="w-[42%] border-r border-gray-700 flex flex-col overflow-hidden">
        <FrameTable
          ref="frameTableRef"
          :highlight-frame-id="selectedFrameId"
          @frame-selected="handleFrameSelected"
        />
      </div>
      <div class="w-[28%] border-r border-gray-700 flex flex-col overflow-hidden">
        <SignalChart />
      </div>
      <div class="w-[30%] flex flex-col overflow-hidden">
        <Timeline
          :related-frame-id="selectedFrameId"
          @select-frame="handleTimelineSelectFrame"
        />
      </div>
    </main>

    <footer class="flex items-center justify-between px-6 py-1.5 bg-gray-800 border-t border-gray-700 text-xs shrink-0">
      <div class="flex items-center gap-4 text-gray-500">
        <span>
          <span :class="store.isCapturing ? 'text-green-400' : 'text-gray-500'">
            ● {{ store.isCapturing ? '捕获中' : '已停止' }}
          </span>
        </span>
        <span>DBC消息: {{ store.dbcMessages.size }}</span>
        <span>时间轴事件: {{ store.timelineEvents.length }}</span>
      </div>
      <div class="flex items-center gap-4 text-gray-500">
        <span>帧数: {{ store.busStats.totalFrames }}</span>
        <span class="text-green-400">RX: {{ store.busStats.rxCount }}</span>
        <span class="text-blue-400">TX: {{ store.busStats.txCount }}</span>
        <span v-if="store.busStats.errorCount > 0" class="text-orange-400">错误: {{ store.busStats.errorCount }}</span>
        <span :class="store.busStats.busLoad > 65 ? 'text-red-400' : store.busStats.busLoad > 45 ? 'text-yellow-400' : 'text-gray-400'">
          负载: {{ store.busLoadPercent }}%
        </span>
      </div>
    </footer>
  </div>
</template>
