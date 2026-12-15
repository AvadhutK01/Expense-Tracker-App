import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  StyleSheet,
  Dimensions,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  useSoftInputHeightChanged,
  useSoftInputHidden,
  useSoftInputShown,
} from 'react-native-avoid-softinput';
import { BarChart, LineChart, PieChart } from 'react-native-chart-kit';
import Markdown from 'react-native-markdown-display';
import apiClient from '../axios/axiosInterceptor';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Ionicons } from '@expo/vector-icons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList } from '../router/MainRoutes';
import { colors, softShadow, formatINR } from '../theme/theme';

type Props = NativeStackScreenProps<RootStackParamList, 'Chat'>;

type ChartDataset = {
  label: string;
  values: number[];
};

type ChartData = {
  chartType: 'bar' | 'line' | 'pie';
  title: string;
  labels: string[];
  values: number[];
  datasets?: ChartDataset[];
};

type Message = {
  role: 'user' | 'model';
  parts: { text: string }[];
  chart?: ChartData;
};

const CHART_COLORS = [
  '#4F46E5',
  '#059669',
  '#F59E0B',
  '#DC2626',
  '#8B5CF6',
  '#EC4899',
  '#0284C7',
  '#84CC16',
];

const QUICK_PROMPTS = [
  'Income vs Expense graph this year',
  'Spent vs Saved chart',
  'Top spending categories',
];

const screenWidth = Dimensions.get('window').width;

export default function ChatScreen({ navigation }: Props) {
  const [messages, setMessages] = useState<Message[]>([
    { role: 'model', parts: [{ text: 'Hello! I am your AI financial assistant. Ask me about your expenses, savings, notes, or request a chart!' }] },
  ]);
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);
  const [selectedPoint, setSelectedPoint] = useState<{
    messageIndex: number;
    label: string;
    value: number;
    seriesLabel?: string;
    x?: number;
    y?: number;
  } | null>(null);
  const [keyboardPadding, setKeyboardPadding] = useState(0);
  const scrollViewRef = useRef<ScrollView>(null);
  const insets = useSafeAreaInsets();

  const updatePadding = (softInputHeight: number) => {
    const adjusted = Math.max(0, softInputHeight - insets.bottom);
    setKeyboardPadding(adjusted);
    if (adjusted > 0) {
      setTimeout(() => {
        scrollViewRef.current?.scrollToEnd({ animated: true });
      }, 80);
    }
  };

  useSoftInputShown(({ softInputHeight }) => {
    updatePadding(softInputHeight);
  });

  useSoftInputHeightChanged(({ softInputHeight }) => {
    if (softInputHeight > 0) {
      updatePadding(softInputHeight);
    }
  });

  useSoftInputHidden(() => {
    setKeyboardPadding(0);
  });

  const sendMessage = async (overrideText?: string) => {
    const textToSend = (overrideText ?? inputText).trim();
    if (!textToSend || loading) return;

    const userMessage: Message = { role: 'user', parts: [{ text: textToSend }] };
    const newHistory = [...messages, userMessage];
    setMessages(newHistory);
    if (!overrideText) setInputText('');
    setLoading(true);

    try {
      const response = await apiClient.post('/chat', {
        message: userMessage.parts[0].text,
        history: messages
          .filter(
            (m) =>
              m.parts[0]?.text?.trim() &&
              m.parts[0].text !== 'Hello! I am your AI financial assistant. Ask me about your expenses, savings, notes, or request a chart!'
          )
          .map((m) => ({ role: m.role, parts: m.parts })),
      });

      const replyText =
        response.data?.text?.trim() || 'Sorry, I received an empty response. Please try again.';
      const chart: ChartData | undefined = response.data?.chart;
      setMessages([
        ...newHistory,
        { role: 'model', parts: [{ text: replyText }], ...(chart ? { chart } : {}) },
      ]);
    } catch (error) {
      console.error('Chat error:', error);
      setMessages([
        ...newHistory,
        { role: 'model', parts: [{ text: 'Sorry, I encountered an error. Please try again.' }] },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const getSummary = async () => {
    if (loading) return;
    setLoading(true);
    setMessages((prev) => [
      ...prev,
      { role: 'user', parts: [{ text: 'Please summarize my financial data.' }] },
    ]);
    try {
      const response = await apiClient.get('/chat/summary');
      const summaryText =
        response.data?.summary?.trim() || 'Unable to generate summary. Please try again.';
      setMessages((prev) => [...prev, { role: 'model', parts: [{ text: summaryText }] }]);
    } catch (error) {
      console.error('Summary error:', error);
      setMessages((prev) => [
        ...prev,
        { role: 'model', parts: [{ text: 'Failed to fetch summary.' }] },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const renderChart = (chart: ChartData, messageIndex: number) => {
    if (!chart?.labels?.length || !chart?.values?.length) return null;

    const chartWidth = Math.max(screenWidth - 88, 220);
    const shortLabels = chart.labels.map((l) => (l.length > 8 ? `${l.slice(0, 7)}…` : l));
    const safeValues = chart.values.map((v) => (Number.isFinite(Number(v)) ? Number(v) : 0));
    const activePoint = selectedPoint?.messageIndex === messageIndex ? selectedPoint : null;

    const chartConfig = {
      backgroundColor: colors.surface,
      backgroundGradientFrom: colors.surface,
      backgroundGradientTo: colors.surface,
      decimalPlaces: 0,
      color: (opacity = 1) => `rgba(79, 70, 229, ${opacity})`,
      labelColor: (opacity = 1) => `rgba(100, 116, 139, ${opacity})`,
      propsForDots: { r: '4.5', strokeWidth: '1.5', stroke: '#ffffff' },
    };

    if (chart.chartType === 'pie') {
      const pieData = chart.labels
        .map((label, idx) => ({
          fullName: label,
          name: label.length > 10 ? `${label.slice(0, 9)}…` : label,
          amount: Math.max(0, safeValues[idx] || 0),
          color: CHART_COLORS[idx % CHART_COLORS.length],
          legendFontColor: colors.textSecondary,
          legendFontSize: 11,
        }))
        .filter((d) => d.amount > 0);

      if (pieData.length === 0) return null;

      return (
        <View style={styles.chartCard}>
          <Text style={styles.chartTitle}>{chart.title}</Text>
          {activePoint ? (
            <View style={styles.selectedPill}>
              <Text style={styles.selectedPillText}>
                {activePoint.label}: {formatINR(activePoint.value)}
              </Text>
            </View>
          ) : null}
          <PieChart
            data={pieData}
            width={chartWidth}
            height={190}
            chartConfig={chartConfig}
            accessor="amount"
            backgroundColor="transparent"
            paddingLeft="10"
            absolute
          />
          <View style={styles.chipWrap}>
            {pieData.map((d, idx) => (
              <TouchableOpacity
                key={idx}
                onPress={() =>
                  setSelectedPoint({
                    messageIndex,
                    label: d.fullName,
                    value: d.amount,
                  })
                }
                style={[styles.chip, activePoint?.label === d.fullName && styles.chipActive]}
              >
                <Text style={styles.chipText}>{d.fullName}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      );
    }

    const scrollableWidth = Math.max(chartWidth, shortLabels.length * 56);
    const seriesColors = [colors.emerald, colors.rose, colors.primary, colors.amber];
    const isLine = chart.chartType === 'line' || Boolean(chart.datasets && chart.datasets.length > 1);

    const lineDatasets =
      chart.datasets && chart.datasets.length > 0
        ? chart.datasets.map((ds, idx) => {
            const lower = ds.label.toLowerCase();
            const color =
              lower.includes('expense') || lower.includes('spent') || lower.includes('loan')
                ? colors.rose
                : lower.includes('income') || lower.includes('sav')
                  ? colors.emerald
                  : seriesColors[idx % seriesColors.length];
            return {
              data: ds.values.map((v) => (Number.isFinite(Number(v)) ? Number(v) : 0)),
              color: () => color,
              strokeWidth: 2.5,
              label: ds.label,
              legendColor: color,
            };
          })
        : [
            {
              data: safeValues,
              color: () => colors.primary,
              strokeWidth: 2.5,
              label: '',
              legendColor: colors.primary,
            },
          ];

    return (
      <View style={styles.chartCard}>
        <Text style={styles.chartTitle}>{chart.title}</Text>
        {chart.datasets && chart.datasets.length > 1 ? (
          <View style={styles.legendRow}>
            {lineDatasets.map((ds, idx) => (
              <View key={idx} style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: ds.legendColor }]} />
                <Text style={styles.legendLabel}>{ds.label}</Text>
              </View>
            ))}
          </View>
        ) : null}

        {!isLine && activePoint ? (
          <View style={styles.selectedPill}>
            <Text style={styles.selectedPillText}>
              {activePoint.label}: {formatINR(activePoint.value)}
            </Text>
          </View>
        ) : null}

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          onScrollBeginDrag={() => activePoint && setSelectedPoint(null)}
        >
          <View style={{ position: 'relative' }}>
            {isLine ? (
              <>
                <LineChart
                  data={{
                    labels: shortLabels,
                    datasets: lineDatasets.map(({ data, color, strokeWidth }) => ({
                      data,
                      color,
                      strokeWidth,
                    })),
                  }}
                  width={scrollableWidth}
                  height={200}
                  withShadow={false}
                  chartConfig={chartConfig}
                  bezier={shortLabels.length > 1}
                  onDataPointClick={({ index, value, x, y }) => {
                    const matchedSeries = lineDatasets.find((ds) => ds.data[index] === value);
                    setSelectedPoint({
                      messageIndex,
                      label: chart.labels[index] ?? shortLabels[index],
                      value,
                      seriesLabel: matchedSeries?.label || undefined,
                      x,
                      y,
                    });
                  }}
                  style={{ borderRadius: 12 }}
                />
                {activePoint && activePoint.x !== undefined && activePoint.y !== undefined ? (
                  <View
                    pointerEvents="none"
                    style={[
                      styles.tooltip,
                      {
                        left: Math.min(Math.max(activePoint.x - 45, 4), scrollableWidth - 115),
                        top: Math.max(activePoint.y - 36, 4),
                      },
                    ]}
                  >
                    <Text style={styles.tooltipText}>
                      {activePoint.seriesLabel ? `${activePoint.seriesLabel}: ` : ''}
                      {formatINR(activePoint.value)}
                    </Text>
                  </View>
                ) : null}
              </>
            ) : (
              <BarChart
                data={{
                  labels: shortLabels,
                  datasets: [{ data: safeValues }],
                }}
                width={scrollableWidth}
                height={210}
                yAxisLabel="₹"
                yAxisSuffix=""
                fromZero
                showValuesOnTopOfBars
                chartConfig={chartConfig}
                style={{ borderRadius: 12 }}
              />
            )}
          </View>
        </ScrollView>

        {!isLine ? (
          <View style={styles.chipWrap}>
            {chart.labels.map((label, idx) => (
              <TouchableOpacity
                key={idx}
                onPress={() =>
                  setSelectedPoint({
                    messageIndex,
                    label,
                    value: safeValues[idx] ?? 0,
                  })
                }
                style={[styles.chip, activePoint?.label === label && styles.chipActive]}
              >
                <Text style={styles.chipText}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      {/* Top Bar (stays pinned) */}
      <View style={[styles.header, { zIndex: 10 }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={20} color={colors.text} />
        </TouchableOpacity>
        <View style={styles.headerTitleWrap}>
          <Text style={styles.headerTitle}>AI Assistant</Text>
          <Text style={styles.headerSub}>Financial Copilot</Text>
        </View>
        <TouchableOpacity onPress={getSummary} style={styles.summaryBtn}>
          <MaterialIcons name="auto-awesome" size={14} color={colors.primary} />
          <Text style={styles.summaryBtnText}>Summarize</Text>
        </TouchableOpacity>
      </View>

      <View style={{ flex: 1, paddingBottom: keyboardPadding }}>

        {/* Messages */}
        <ScrollView
          ref={scrollViewRef}
          onContentSizeChange={() => scrollViewRef.current?.scrollToEnd({ animated: true })}
          onScrollBeginDrag={() => selectedPoint && setSelectedPoint(null)}
          onTouchStart={() => selectedPoint && setSelectedPoint(null)}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.messagesContent}
          style={{ flex: 1 }}
        >
          {messages.map((msg, index) => {
            const isUser = msg.role === 'user';
            return (
              <View
                key={index}
                style={[
                  styles.bubble,
                  msg.chart ? { width: '100%' } : { maxWidth: '85%' },
                  isUser ? styles.userBubble : [styles.modelBubble, softShadow],
                ]}
              >
                {isUser ? (
                  <Text style={styles.userText}>{msg.parts[0].text}</Text>
                ) : (
                  <>
                    <Markdown style={markdownStyles}>{msg.parts[0].text}</Markdown>
                    {msg.chart ? renderChart(msg.chart, index) : null}
                  </>
                )}
              </View>
            );
          })}

          {messages.length === 1 && !loading && (
            <View style={styles.quickPromptsWrap}>
              {QUICK_PROMPTS.map((prompt, idx) => (
                <TouchableOpacity
                  key={idx}
                  onPress={() => sendMessage(prompt)}
                  style={styles.quickPromptChip}
                >
                  <Text style={styles.quickPromptText}>{prompt}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {loading && (
            <View style={[styles.bubble, styles.modelBubble, styles.loadingBubble]}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.thinkingText}>Thinking...</Text>
            </View>
          )}
        </ScrollView>

        {/* Input Dock */}
        <View style={styles.inputDock}>
          <TextInput
            style={styles.input}
            placeholder="Ask about expenses, savings, or charts..."
            placeholderTextColor={colors.textMuted}
            value={inputText}
            onChangeText={setInputText}
            onSubmitEditing={() => sendMessage()}
          />
          <TouchableOpacity
            onPress={() => sendMessage()}
            disabled={!inputText.trim() || loading}
            style={[
              styles.sendBtn,
              (!inputText.trim() || loading) && { opacity: 0.5 },
            ]}
          >
            <Ionicons name="send" size={18} color={colors.white} />
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.surfaceAlt,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  headerTitleWrap: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  headerSub: {
    fontSize: 11,
    color: colors.textMuted,
    fontWeight: '500',
  },
  summaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
  },
  summaryBtnText: {
    color: colors.primary,
    fontWeight: '700',
    fontSize: 12,
    marginLeft: 5,
  },
  messagesContent: {
    padding: 16,
    paddingBottom: 24,
  },
  bubble: {
    padding: 14,
    borderRadius: 20,
    marginBottom: 12,
  },
  userBubble: {
    backgroundColor: colors.primary,
    alignSelf: 'flex-end',
    borderBottomRightRadius: 6,
  },
  modelBubble: {
    backgroundColor: colors.surface,
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: colors.border,
    borderBottomLeftRadius: 6,
  },
  userText: {
    color: colors.white,
    fontSize: 15,
    lineHeight: 21,
  },
  loadingBubble: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  thinkingText: {
    marginLeft: 8,
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '500',
  },
  quickPromptsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 4,
  },
  quickPromptChip: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
    marginRight: 8,
    marginBottom: 8,
  },
  quickPromptText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '600',
  },
  chartCard: {
    marginTop: 10,
    backgroundColor: colors.bg,
    borderRadius: 16,
    padding: 10,
    borderWidth: 1,
    borderColor: colors.border,
    width: '100%',
    overflow: 'hidden',
  },
  chartTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
    marginBottom: 6,
    paddingHorizontal: 4,
  },
  selectedPill: {
    backgroundColor: colors.primarySoft,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginBottom: 6,
    alignSelf: 'flex-start',
  },
  selectedPillText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginRight: 14,
  },
  legendDot: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
    marginRight: 5,
  },
  legendLabel: {
    fontSize: 11,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  tooltip: {
    position: 'absolute',
    backgroundColor: '#0F172A',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  tooltipText: {
    color: colors.white,
    fontSize: 11,
    fontWeight: '700',
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 6,
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    marginRight: 6,
    marginBottom: 6,
  },
  chipActive: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
  },
  chipText: {
    fontSize: 11,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  inputDock: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  input: {
    flex: 1,
    backgroundColor: colors.surfaceAlt,
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 11,
    fontSize: 15,
    color: colors.text,
    marginRight: 10,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
});

const markdownStyles = StyleSheet.create({
  body: {
    color: colors.text,
    fontSize: 15,
    lineHeight: 22,
  },
  strong: {
    fontWeight: '700',
    color: colors.text,
  },
  em: {
    fontStyle: 'italic',
  },
  heading1: {
    fontSize: 19,
    fontWeight: '700',
    marginTop: 8,
    marginBottom: 4,
    color: colors.text,
  },
  heading2: {
    fontSize: 17,
    fontWeight: '700',
    marginTop: 6,
    marginBottom: 4,
    color: colors.text,
  },
  bullet_list: {
    marginTop: 4,
    marginBottom: 4,
  },
  ordered_list: {
    marginTop: 4,
    marginBottom: 4,
  },
  paragraph: {
    marginTop: 3,
    marginBottom: 3,
  },
});
