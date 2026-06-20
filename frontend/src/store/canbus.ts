import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import type {
  CanFrame,
  DbcMessage,
  BusStats,
  TimelineEvent,
  TimelineEventType,
  AnomalyType,
  AnomalyEvent,
  ManualMarkEvent
} from '../types';
import { parseDbc, decodeCanFrame, DEFAULT_DBC_CONTENT } from '../utils/dbc-parser';

let frameIdCounter = 0;
let eventIdCounter = 0;

const MARK_COLORS = ['#EF4444', '#F59E0B', '#10B981', '#3B82F6', '#8B5CF6', '#EC4899'];

export const useCanBusStore = defineStore('canbus', () => {
  const frames = ref<CanFrame[]>([]);
  const signals = ref<Map<string, { name: string; data: { time: number; value: number }[] }>>(new Map());
  const dbcMessages = ref<Map<number, DbcMessage>>(new Map());
  const filterId = ref('');
  const filterText = ref('');
  const isCapturing = ref(false);
  const pollInterval = ref<number | null>(null);
  const timelineEvents = ref<TimelineEvent[]>([]);
  const activeFilters = ref<Set<TimelineEventType>>(new Set());
  const lastFrameTime = ref<number>(0);

  const busStats = ref<BusStats>({
    totalFrames: 0,
    rxCount: 0,
    txCount: 0,
    errorCount: 0,
    busLoad: 0,
    lastUpdate: Date.now()
  });

  const filteredFrames = computed(() => {
    let result = frames.value;

    if (filterId.value.trim()) {
      const idFilter = filterId.value.trim().toLowerCase().replace(/^0x/, '');
      result = result.filter(f =>
        f.arbitrationId.toString(16).toLowerCase().includes(idFilter)
      );
    }

    if (filterText.value.trim()) {
      const textFilter = filterText.value.trim().toLowerCase();
      result = result.filter(f => {
        if (f.arbitrationId.toString(16).toLowerCase().includes(textFilter)) return true;
        if (f.data.toLowerCase().includes(textFilter)) return true;
        for (const key of Object.keys(f.decoded)) {
          if (key.toLowerCase().includes(textFilter)) return true;
        }
        return false;
      });
    }

    return result;
  });

  const busLoadPercent = computed(() => {
    return busStats.value.busLoad.toFixed(1);
  });

  const filteredTimelineEvents = computed(() => {
    let events = [...timelineEvents.value].sort((a, b) => a.timestamp - b.timestamp);
    if (activeFilters.value.size > 0) {
      events = events.filter(e => activeFilters.value.has(e.type));
    }
    return events;
  });

  const timelineStats = computed(() => {
    const counts: Record<string, number> = {
      capture_start: 0,
      capture_stop: 0,
      anomaly: 0,
      manual_mark: 0,
      export: 0,
      dbc_load: 0,
      clear: 0
    };
    for (const e of timelineEvents.value) {
      counts[e.type] = (counts[e.type] || 0) + 1;
    }
    return counts;
  });

  function addTimelineEvent(event: Omit<TimelineEvent, 'id' | 'timestamp'> & { timestamp?: number }) {
    const fullEvent: TimelineEvent = {
      ...event,
      id: `evt-${++eventIdCounter}`,
      timestamp: event.timestamp ?? Date.now()
    } as TimelineEvent;
    timelineEvents.value.push(fullEvent);
    if (timelineEvents.value.length > 500) {
      timelineEvents.value = timelineEvents.value.slice(-500);
    }
    return fullEvent;
  }

  function detectAnomalies(frame: CanFrame): AnomalyEvent[] {
    const anomalies: AnomalyEvent[] = [];
    const now = Date.now();

    if (lastFrameTime.value > 0 && now - lastFrameTime.value > 2000) {
      anomalies.push({
        id: '',
        timestamp: now,
        type: 'anomaly',
        anomalyType: 'timeout',
        severity: 'medium',
        description: `帧间隔超时: 距离上一帧 ${((now - lastFrameTime.value) / 1000).toFixed(1)}s`,
        relatedFrameId: frame.id,
        details: { gapMs: now - lastFrameTime.value, threshold: 2000 }
      });
    }

    const msgDef = dbcMessages.value.get(frame.arbitrationId);
    if (msgDef) {
      for (const signal of msgDef.signals) {
        const value = frame.decoded[signal.name];
        if (typeof value === 'number') {
          if (value < signal.minValue || value > signal.maxValue) {
            anomalies.push({
              id: '',
              timestamp: now,
              type: 'anomaly',
              anomalyType: 'signal_out_of_range',
              severity: value < signal.minValue - (signal.maxValue - signal.minValue) * 0.5
                || value > signal.maxValue + (signal.maxValue - signal.minValue) * 0.5
                ? 'critical' : 'high',
              description: `信号 ${signal.name} 越界: ${value}${signal.unit} (范围: ${signal.minValue}~${signal.maxValue})`,
              relatedFrameId: frame.id,
              details: {
                signal: signal.name,
                value,
                min: signal.minValue,
                max: signal.maxValue,
                unit: signal.unit
              }
            });
          }
        }
      }
    }

    if (busStats.value.busLoad > 65) {
      const lastOverload = [...timelineEvents.value].reverse()
        .find(e => e.type === 'anomaly' && (e as AnomalyEvent).anomalyType === 'bus_overload');
      if (!lastOverload || now - lastOverload.timestamp > 5000) {
        anomalies.push({
          id: '',
          timestamp: now,
          type: 'anomaly',
          anomalyType: 'bus_overload',
          severity: busStats.value.busLoad > 85 ? 'critical' : 'high',
          description: `总线负载过高: ${busStats.value.busLoad.toFixed(1)}%`,
          details: { busLoad: busStats.value.busLoad, threshold: 65 }
        });
      }
    }

    lastFrameTime.value = now;
    return anomalies;
  }

  function addFrame(frame: CanFrame) {
    frames.value.push(frame);
    if (frames.value.length > 500) {
      frames.value = frames.value.slice(-500);
    }

    busStats.value.totalFrames++;
    if (frame.direction === 'RX') busStats.value.rxCount++;
    else busStats.value.txCount++;
    busStats.value.lastUpdate = Date.now();

    // Update signal history
    const msgDef = dbcMessages.value.get(frame.arbitrationId);
    if (msgDef) {
      const decoded = decodeCanFrame(frame, msgDef);
      frame.decoded = decoded;
      for (const [name, value] of Object.entries(decoded)) {
        if (!signals.value.has(name)) {
          signals.value.set(name, { name, data: [] });
        }
        const sig = signals.value.get(name)!;
        sig.data.push({ time: frame.timestamp, value });
        if (sig.data.length > 100) {
          sig.data = sig.data.slice(-100);
        }
      }
    }

    // Simulate bus load (random 15-45%)
    busStats.value.busLoad = 15 + Math.random() * 30;

    const anomalies = detectAnomalies(frame);
    for (const anomaly of anomalies) {
      addTimelineEvent(anomaly);
      busStats.value.errorCount++;
    }
  }

  function clearFrames() {
    const clearedFrameCount = frames.value.length;
    const clearedEventCount = timelineEvents.value.length;
    frames.value = [];
    signals.value = new Map();
    busStats.value = {
      totalFrames: 0,
      rxCount: 0,
      txCount: 0,
      errorCount: 0,
      busLoad: 0,
      lastUpdate: Date.now()
    };
    frameIdCounter = 0;
    lastFrameTime.value = 0;
    addTimelineEvent({
      type: 'clear',
      description: `已清除 ${clearedFrameCount} 帧数据和 ${clearedEventCount} 条事件`,
      clearedFrameCount,
      clearedEventCount
    });
  }

  function loadMockDbc() {
    parseAndLoadDbc(DEFAULT_DBC_CONTENT);
    addTimelineEvent({
      type: 'dbc_load',
      description: `加载 DBC 定义: ${dbcMessages.value.size} 条消息`,
      messageCount: dbcMessages.value.size
    });
  }

  function parseAndLoadDbc(text: string) {
    dbcMessages.value = parseDbc(text);
  }

  function generateMockFrame(): CanFrame {
    const messageIds = Array.from(dbcMessages.value.keys());
    const arbId = messageIds.length > 0
      ? messageIds[Math.floor(Math.random() * messageIds.length)]
      : 0x7DF;

    const msgDef = dbcMessages.value.get(arbId);

    // Generate realistic OBD-II values
    const rpm = Math.floor(800 + Math.random() * 5200);
    const speed = Math.floor(Math.random() * 120);
    const temp = Math.floor(70 + Math.random() * 35);
    const throttle = Math.floor(Math.random() * 100);
    const load = Math.floor(Math.random() * 100);

    // Encode values into bytes (simplified encoding for display)
    const rpmRaw = Math.round(rpm / 0.25);
    const rpmLow = rpmRaw & 0xFF;
    const rpmHigh = (rpmRaw >> 8) & 0xFF;
    const speedByte = speed & 0xFF;
    const tempByte = (temp + 40) & 0xFF;
    const throttleByte = Math.round(throttle / 0.392) & 0xFF;
    const loadByte = Math.round(load / 0.392) & 0xFF;

    const dataBytes = [rpmLow, rpmHigh, speedByte, tempByte, throttleByte, loadByte, 0x00, 0x00];
    const dataHex = dataBytes.map(b => b.toString(16).padStart(2, '0').toUpperCase()).join(' ');

    const frame: CanFrame = {
      id: `frame-${++frameIdCounter}`,
      timestamp: Date.now(),
      arbitrationId: arbId,
      dlc: 8,
      data: dataHex,
      decoded: {},
      direction: Math.random() > 0.3 ? 'RX' : 'TX'
    };

    if (msgDef) {
      frame.decoded = {
        EngineRPM: rpm,
        VehicleSpeed: speed,
        CoolantTemp: temp,
        ThrottlePosition: throttle,
        EngineLoad: load
      };
    }

    return frame;
  }

  function startCapture() {
    if (isCapturing.value) return;
    isCapturing.value = true;
    lastFrameTime.value = 0;

    const dbcPreloaded = dbcMessages.value.size > 0;
    if (!dbcPreloaded) {
      loadMockDbc();
    }

    addTimelineEvent({
      type: 'capture_start',
      description: dbcPreloaded ? '开始捕获 CAN 总线数据' : '开始捕获 CAN 总线数据（已自动加载 DBC）'
    });

    pollInterval.value = window.setInterval(() => {
      const frame = generateMockFrame();
      addFrame(frame);
    }, 200);
  }

  function stopCapture() {
    if (!isCapturing.value) return;
    isCapturing.value = false;
    if (pollInterval.value !== null) {
      clearInterval(pollInterval.value);
      pollInterval.value = null;
    }
    addTimelineEvent({
      type: 'capture_stop',
      description: `停止捕获，累计 ${busStats.value.totalFrames} 帧`,
      frameCount: busStats.value.totalFrames
    });
  }

  function addManualMark(
    description: string,
    options: { relatedFrameId?: string; author?: string; color?: string; tags?: string[] } = {}
  ) {
    const color = options.color ?? MARK_COLORS[Math.floor(Math.random() * MARK_COLORS.length)];
    const mark = addTimelineEvent({
      type: 'manual_mark',
      description,
      relatedFrameId: options.relatedFrameId,
      author: options.author ?? '当前用户',
      color,
      tags: options.tags
    }) as ManualMarkEvent;
    return mark;
  }

  function removeTimelineEvent(id: string) {
    const idx = timelineEvents.value.findIndex(e => e.id === id);
    if (idx !== -1) timelineEvents.value.splice(idx, 1);
  }

  function toggleTimelineFilter(type: TimelineEventType) {
    if (activeFilters.value.has(type)) {
      activeFilters.value.delete(type);
    } else {
      activeFilters.value.add(type);
    }
    activeFilters.value = new Set(activeFilters.value);
  }

  function clearTimelineFilters() {
    activeFilters.value = new Set();
  }

  function logExport(format: 'csv' | 'json', fileName: string, recordCount: number) {
    addTimelineEvent({
      type: 'export',
      description: `导出 ${recordCount} 条记录为 ${format.toUpperCase()} 文件`,
      format,
      recordCount,
      fileName
    });
  }

  function decodeFrame(frame: CanFrame): Record<string, number> {
    const msgDef = dbcMessages.value.get(frame.arbitrationId);
    if (!msgDef) return {};
    return decodeCanFrame(frame, msgDef);
  }

  function exportFrames(): string {
    const header = 'Timestamp,Direction,CAN_ID,DLC,Data,Decoded\n';
    const rows = frames.value.map(f => {
      const decodedStr = Object.entries(f.decoded)
        .map(([k, v]) => `${k}=${v}`)
        .join('; ');
      return `${f.timestamp},${f.direction},0x${f.arbitrationId.toString(16).toUpperCase()},${f.dlc},"${f.data}","${decodedStr}"`;
    }).join('\n');
    return header + rows;
  }

  return {
    frames,
    signals,
    dbcMessages,
    filterId,
    filterText,
    busStats,
    isCapturing,
    timelineEvents,
    activeFilters,
    filteredFrames,
    filteredTimelineEvents,
    busLoadPercent,
    timelineStats,
    addFrame,
    clearFrames,
    loadMockDbc,
    parseAndLoadDbc,
    startCapture,
    stopCapture,
    decodeFrame,
    exportFrames,
    addTimelineEvent,
    addManualMark,
    removeTimelineEvent,
    toggleTimelineFilter,
    clearTimelineFilters,
    logExport
  };
});
