import React, { useState, useRef } from 'react';
import { View, Text, TextInput, TouchableOpacity, ScrollView, ActivityIndicator, StyleSheet, Dimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { BarChart, LineChart, PieChart } from 'react-native-chart-kit';
import Markdown from 'react-native-markdown-display';
import tw from 'tailwind-react-native-classnames';
import apiClient from '../axios/axiosInterceptor';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList } from '../router/MainRoutes';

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
  '#3B82F6',
  '#10B981',
  '#F59E0B',
  '#EF4444',
  '#8B5CF6',
  '#EC4899',
  '#06B6D4',
  '#84CC16',
];

const screenWidth = Dimensions.get('window').width;

export default function ChatScreen({ navigation }: Props) {
  const [messages, setMessages] = useState<Message[]>([
    { role: 'model', parts: [{ text: 'Hello! I am your AI financial assistant. How can I help you today?' }] }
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
  const scrollViewRef = useRef<ScrollView>(null);

  const sendMessage = async () => {
    if (!inputText.trim()) return;

    const userMessage: Message = { role: 'user', parts: [{ text: inputText.trim() }] };
    const newHistory = [...messages, userMessage];
    setMessages(newHistory);
    setInputText('');
    setLoading(true);

    try {
      const response = await apiClient.post('/chat', {
        message: userMessage.parts[0].text,
        history: messages
          .filter(
            (m) =>
              m.parts[0]?.text?.trim() &&
              m.parts[0].text !== 'Hello! I am your AI financial assistant. How can I help you today?'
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
      setMessages([...newHistory, { role: 'model', parts: [{ text: 'Sorry, I encountered an error. Please try again.' }] }]);
    } finally {
      setLoading(false);
    }
  };

  const getSummary = async () => {
    setLoading(true);
    setMessages([...messages, { role: 'user', parts: [{ text: 'Please summarize my financial data.' }] }]);
    try {
      const response = await apiClient.get('/chat/summary');
      const summaryText =
        response.data?.summary?.trim() || 'Unable to generate summary. Please try again.';
      setMessages(prev => [...prev, { role: 'model', parts: [{ text: summaryText }] }]);
    } catch (error) {
      console.error('Summary error:', error);
      setMessages(prev => [...prev, { role: 'model', parts: [{ text: 'Failed to fetch summary.' }] }]);
    } finally {
      setLoading(false);
    }
  };

  const renderChart = (chart: ChartData, messageIndex: number) => {
    if (!chart?.labels?.length || !chart?.values?.length) return null;

    const chartWidth = Math.max(screenWidth - 88, 220);
    const shortLabels = chart.labels.map((l) =>
      l.length > 8 ? `${l.slice(0, 7)}…` : l
    );
    const safeValues = chart.values.map((v) => (Number.isFinite(Number(v)) ? Number(v) : 0));
    const activePoint = selectedPoint?.messageIndex === messageIndex ? selectedPoint : null;

    const chartConfig = {
      backgroundColor: '#ffffff',
      backgroundGradientFrom: '#ffffff',
      backgroundGradientTo: '#f9fafb',
      decimalPlaces: 0,
      color: (opacity = 1) => `rgba(37, 99, 235, ${opacity})`,
      labelColor: (opacity = 1) => `rgba(75, 85, 99, ${opacity})`,
      propsForDots: { r: '5', strokeWidth: '1.5', stroke: '#2563EB' },
    };

    if (chart.chartType === 'pie') {
      const pieData = chart.labels
        .map((label, idx) => ({
          fullName: label,
          name: label.length > 10 ? `${label.slice(0, 9)}…` : label,
          amount: Math.max(0, safeValues[idx] || 0),
          color: CHART_COLORS[idx % CHART_COLORS.length],
          legendFontColor: '#4B5563',
          legendFontSize: 11,
        }))
        .filter((d) => d.amount > 0);

      if (pieData.length === 0) return null;

      return (
        <View style={[tw`mt-2 bg-white rounded-xl p-2 border border-gray-200`, { width: '100%', overflow: 'hidden' }]}>
          <Text style={tw`text-sm font-bold text-gray-800 mb-1 px-1`}>{chart.title}</Text>
          {activePoint ? (
            <View style={tw`bg-blue-50 border border-blue-200 rounded-lg px-2 py-1 mx-1 mb-1`}>
              <Text style={tw`text-xs font-semibold text-blue-700`}>
                {activePoint.label}: ₹{activePoint.value.toLocaleString('en-IN')}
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
          <View style={tw`flex-row flex-wrap px-1 mt-1`}>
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
                style={[
                  tw`px-2 py-1 rounded-full mr-1.5 mb-1.5 border`,
                  activePoint?.label === d.fullName
                    ? tw`bg-blue-100 border-blue-400`
                    : tw`bg-gray-50 border-gray-200`,
                ]}
              >
                <Text style={tw`text-xs text-gray-700`}>{d.fullName}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      );
    }

    const scrollableWidth = Math.max(chartWidth, shortLabels.length * 56);
    const seriesColors = ['#10B981', '#EF4444', '#3B82F6', '#F59E0B'];
    const isLine = chart.chartType === 'line' || Boolean(chart.datasets && chart.datasets.length > 1);

    const lineDatasets =
      chart.datasets && chart.datasets.length > 0
        ? chart.datasets.map((ds, idx) => {
            const lower = ds.label.toLowerCase();
            const color =
              lower.includes('expense') || lower.includes('spent') || lower.includes('loan')
                ? '#EF4444'
                : lower.includes('income') || lower.includes('sav')
                  ? '#10B981'
                  : seriesColors[idx % seriesColors.length];
            return {
              data: ds.values.map((v) => (Number.isFinite(Number(v)) ? Number(v) : 0)),
              color: () => color,
              strokeWidth: 2,
              label: ds.label,
              legendColor: color,
            };
          })
        : [
            {
              data: safeValues,
              color: () => '#2563EB',
              strokeWidth: 2,
              label: '',
              legendColor: '#2563EB',
            },
          ];

    return (
      <View style={[tw`mt-2 bg-white rounded-xl p-2 border border-gray-200`, { width: '100%', overflow: 'hidden' }]}>
        <Text style={tw`text-sm font-bold text-gray-800 mb-1 px-1`}>{chart.title}</Text>
        {activePoint ? (
          <View style={tw`bg-blue-50 border border-blue-200 rounded-lg px-2 py-1 mx-1 mb-2`}>
            <Text style={tw`text-xs font-semibold text-blue-700`}>
              {activePoint.seriesLabel ? `${activePoint.seriesLabel} • ` : ''}
              {activePoint.label}: ₹{activePoint.value.toLocaleString('en-IN')}
            </Text>
          </View>
        ) : (
          <Text style={tw`text-xs text-gray-400 px-1 mb-1`}>
            {isLine ? 'Tap any dot to inspect value' : 'Tap any label below to inspect value'}
          </Text>
        )}
        {chart.datasets && chart.datasets.length > 1 ? (
          <View style={tw`flex-row flex-wrap px-1 mb-2`}>
            {lineDatasets.map((ds, idx) => (
              <View key={idx} style={tw`flex-row items-center mr-3 mb-1`}>
                <View style={[tw`w-2.5 h-2.5 rounded-full mr-1`, { backgroundColor: ds.legendColor }]} />
                <Text style={tw`text-xs text-gray-600`}>{ds.label}</Text>
              </View>
            ))}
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
                    style={{
                      position: 'absolute',
                      left: Math.min(Math.max(activePoint.x - 52, 4), scrollableWidth - 124),
                      top: Math.max(activePoint.y - 42, 4),
                      backgroundColor: '#1F2937',
                      paddingHorizontal: 8,
                      paddingVertical: 4,
                      borderRadius: 8,
                      minWidth: 90,
                    }}
                  >
                    <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '600' }}>
                      {activePoint.seriesLabel ? `${activePoint.seriesLabel}: ` : `${activePoint.label}: `}
                      ₹{activePoint.value.toLocaleString('en-IN')}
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
          <View style={tw`flex-row flex-wrap px-1 mt-1`}>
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
                style={[
                  tw`px-2 py-1 rounded-full mr-1.5 mb-1.5 border`,
                  activePoint?.label === label
                    ? tw`bg-blue-100 border-blue-400`
                    : tw`bg-gray-50 border-gray-200`,
                ]}
              >
                <Text style={tw`text-xs text-gray-700`}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <SafeAreaView style={tw`flex-1 bg-white`}>
      <KeyboardAvoidingView
        style={tw`flex-1`}
        behavior="padding"
      >
        <View style={tw`flex-row items-center p-4 border-b border-gray-200`}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={tw`mr-3`}>
            <MaterialIcons name="arrow-back" size={24} color="black" />
          </TouchableOpacity>
          <Text style={tw`text-lg font-bold flex-1`}>AI Assistant</Text>
          <TouchableOpacity onPress={getSummary} style={tw`bg-blue-100 px-3 py-1 rounded-full`}>
            <Text style={tw`text-blue-600 font-semibold text-sm`}>Summarize</Text>
          </TouchableOpacity>
        </View>

        <ScrollView
          ref={scrollViewRef}
          onContentSizeChange={() => scrollViewRef.current?.scrollToEnd({ animated: true })}
          onScrollBeginDrag={() => selectedPoint && setSelectedPoint(null)}
          onTouchStart={() => selectedPoint && setSelectedPoint(null)}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={tw`p-4`}
          style={tw`flex-1`}
        >
          {messages.map((msg, index) => (
            <View
              key={index}
              style={[
                tw`p-3 rounded-2xl mb-3`,
                msg.chart ? { width: '100%' } : { maxWidth: '85%' },
                msg.role === 'user'
                  ? tw`bg-blue-500 self-end`
                  : [tw`bg-gray-100 border border-gray-200`, !msg.chart && tw`self-start`],
              ]}
            >
              {msg.role === 'user' ? (
                <Text style={tw`text-white text-base`}>
                  {msg.parts[0].text}
                </Text>
              ) : (
                <>
                  <Markdown style={markdownStyles}>
                    {msg.parts[0].text}
                  </Markdown>
                  {msg.chart ? renderChart(msg.chart, index) : null}
                </>
              )}
            </View>
          ))}
          {loading && (
            <View style={tw`self-start bg-gray-200 p-3 rounded-2xl mb-3`}>
              <ActivityIndicator size="small" color="#000" />
            </View>
          )}
        </ScrollView>

        <View style={tw`flex-row p-3 border-t border-gray-200 items-center`}>
          <TextInput
            style={tw`flex-1 bg-gray-100 p-3 rounded-full mr-3 text-base`}
            placeholder="Type a message..."
            value={inputText}
            onChangeText={setInputText}
            onSubmitEditing={sendMessage}
          />
          <TouchableOpacity
            onPress={sendMessage}
            style={tw`bg-blue-500 p-3 rounded-full`}
          >
            <MaterialIcons name="send" size={24} color="white" />
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const markdownStyles = StyleSheet.create({
  body: {
    color: '#1F2937',
    fontSize: 15,
    lineHeight: 22,
  },
  strong: {
    fontWeight: 'bold',
    color: '#111827',
  },
  em: {
    fontStyle: 'italic',
  },
  heading1: {
    fontSize: 20,
    fontWeight: 'bold',
    marginTop: 10,
    marginBottom: 5,
    color: '#111827',
  },
  heading2: {
    fontSize: 18,
    fontWeight: 'bold',
    marginTop: 8,
    marginBottom: 4,
    color: '#111827',
  },
  bullet_list: {
    marginTop: 5,
    marginBottom: 5,
  },
  ordered_list: {
    marginTop: 5,
    marginBottom: 5,
  },
  paragraph: {
    marginTop: 4,
    marginBottom: 4,
  },
});
