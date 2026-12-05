import React, { useEffect, useState, useCallback, useRef, useMemo } from 'react'
import {
  View,
  Text,
  SafeAreaView,
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  TouchableOpacity,
  Dimensions,
} from 'react-native'
import { Picker } from '@react-native-picker/picker'
import { NativeStackScreenProps } from '@react-navigation/native-stack'
import { RootStackParamList } from '../router/MainRoutes'
import tw from 'tailwind-react-native-classnames'
import { Card } from 'react-native-paper'
import apiClient from '../axios/axiosInterceptor'
import { endpoints } from '../axios/endpoint'
import Toast from 'react-native-toast-message'
import { useDashboard } from '../context/DashboardContext'
import { LineChart, PieChart } from 'react-native-chart-kit'

// Icons
import MaterialIcons from '@expo/vector-icons/MaterialIcons'
import FontAwesome5 from '@expo/vector-icons/FontAwesome5'

type Props = NativeStackScreenProps<RootStackParamList, 'Home'>

type Category = {
  _id: string
  name: string
  amount: number
  trend?: {
    direction: 'up' | 'down'
    changeType: 'add' | 'subtract'
  }
}

type GraphPoint = {
  label: string
  fullLabel: string
  series1: number
  series2: number
}

// Dynamic color generator using HSL for visually distinct, pleasant colors
const generateColor = (index: number, total: number): string => {
  const hue = (index * 360 / Math.max(total, 1)) % 360
  const saturation = 65 + (index % 3) * 10 // 65-85%
  const lightness = 45 + (index % 2) * 10 // 45-55%
  return `hsl(${hue}, ${saturation}%, ${lightness}%)`
}

const screenWidth = Dimensions.get('window').width

export default function HomeScreen({ navigation }: Props) {
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [topCategories, setTopCategories] = useState<Category[]>([])
  const [otherCategories, setOtherCategories] = useState<Category[]>([])
  const [activeTab, setActiveTab] = useState<'dashboard' | 'graphs'>('dashboard')
  const [graphType, setGraphType] = useState<'savings_vs_loan' | 'income_vs_expense'>('savings_vs_loan')
  const [granularity, setGranularity] = useState<'daily' | 'monthly' | 'yearly'>('daily')
  const [selectedYear, setSelectedYear] = useState<number>(new Date().getFullYear())
  const [availableYears, setAvailableYears] = useState<number[]>([])
  const [graphPoints, setGraphPoints] = useState<GraphPoint[]>([])
  const [graphPage, setGraphPage] = useState(1)
  const [hasMoreGraph, setHasMoreGraph] = useState(false)
  const [graphLoading, setGraphLoading] = useState(false)
  const [loadingMoreGraph, setLoadingMoreGraph] = useState(false)
  const [selectedGraphPoint, setSelectedGraphPoint] = useState<{
    label: string
    series: string
    value: number
    x: number
    y: number
  } | null>(null)
  const chartScrollRef = useRef<ScrollView>(null)
  const pendingScrollAdjustRef = useRef<'end' | number | null>(null)
  const { setRefreshDashboard } = useDashboard()

  const fetchData = async () => {
    try {
      const res = await apiClient.get(endpoints.categoryEndpoint)
      const all = res.data.categories || []
      let top = all.filter(
        (item: Category) =>
          item.name.toLowerCase() === 'savings' || item.name.toLowerCase() === 'loan'
      )

      top.sort((a: any, b: any) => {
        const order = ['savings', 'loan']
        return order.indexOf(a.name.toLowerCase()) - order.indexOf(b.name.toLowerCase())
      })

      const rest = all.filter(
        (item: Category) =>
          item.name.toLowerCase() !== 'loan' && item.name.toLowerCase() !== 'savings'
      )

      setTopCategories(top)
      setOtherCategories(rest)

      if (all.length === 0) {
        Toast.show({
          type: 'info',
          text1: 'No categories found',
          text2: 'Please initiate categories to begin',
        })
      }
    } catch (error: any) {
      Toast.show({
        type: 'error',
        text1: 'Error',
        text2: error?.response?.data?.message || 'Failed to fetch categories',
      })
      console.error('Failed to fetch categories:', error)
    } finally {
      setLoading(false)
    }
  }

  const POINT_WIDTH = 48

  const fetchGraphData = useCallback(
    async (pageToFetch = 1, appendOlder = false) => {
      try {
        if (appendOlder) {
          setLoadingMoreGraph(true)
        } else {
          setGraphLoading(true)
          setSelectedGraphPoint(null)
        }

        const res = await apiClient.get(endpoints.graphData, {
          params: {
            type: graphType,
            granularity,
            year: selectedYear,
            page: pageToFetch,
          },
        })

        const newPoints: GraphPoint[] = res.data.points || []
        const years: number[] = res.data.availableYears || []
        const pagination = res.data.pagination || {}

        setAvailableYears(years)
        if (!appendOlder && years.length > 0 && !years.includes(selectedYear)) {
          setSelectedYear(years[0])
        }

        setGraphPage(pagination.page || pageToFetch)
        setHasMoreGraph(Boolean(pagination.hasMore))

        if (appendOlder) {
          pendingScrollAdjustRef.current = newPoints.length * POINT_WIDTH
          setGraphPoints(prev => [...newPoints, ...prev])
        } else {
          pendingScrollAdjustRef.current = 'end'
          setGraphPoints(newPoints)
        }
      } catch (error) {
        console.error('Failed to fetch graph data:', error)
      } finally {
        setGraphLoading(false)
        setLoadingMoreGraph(false)
      }
    },
    [graphType, granularity, selectedYear]
  )

  useEffect(() => {
    const initFetch = async () => {
      setLoading(true)
      await fetchData()
    }
    initFetch()
    setRefreshDashboard(fetchData)
  }, [])

  useEffect(() => {
    if (activeTab === 'graphs') {
      fetchGraphData(1, false)
    }
  }, [activeTab, fetchGraphData])

  const onRefresh = useCallback(async () => {
    setRefreshing(true)
    if (activeTab === 'graphs') {
      await fetchGraphData(1, false)
    } else {
      await fetchData()
    }
    setRefreshing(false)
  }, [activeTab, fetchGraphData])

  const renderCategoryCard = (item: Category) => {
    const name = item.name.toLowerCase()
    const isSavings = name === 'savings'
    const isLoan = name === 'loan'

    const renderArrow = () => {
      if (!item.trend) return null;
      const { direction } = item.trend;

      let color = 'gray';
      if (isSavings) {
        color = direction === 'up' ? 'green' : 'red';
      } else if (isLoan) {
        color = direction === 'up' ? 'red' : 'green';
      }

      return (
        <MaterialIcons
          name={direction === 'up' ? 'arrow-upward' : 'arrow-downward'}
          size={18}
          color={color}
          style={tw`ml-1`}
        />
      );
    };

    return (
      <Card
        key={item._id}
        style={[
          tw`m-2 flex-1 rounded-2xl`,
          {
            elevation: 4,
            backgroundColor: '#fff',
            shadowColor: '#000',
            shadowOpacity: 0.1,
            shadowRadius: 10,
          },
        ]}
      >
        <View style={tw`p-4`}>
          <View style={tw`flex-row justify-between items-center`}>
            <View style={tw`flex-row items-center`}>
              {isSavings ? (
                <MaterialIcons name="savings" size={24} color="#4B5563" />
              ) : isLoan ? (
                <FontAwesome5 name="money-check-alt" size={22} color="#4B5563" />
              ) : (
                <Text style={tw`text-lg font-semibold text-gray-800`}>{item.name}</Text>
              )}
            </View>
            <View style={tw`flex-row items-center`}>
              <Text style={tw`text-lg font-bold text-blue-600`}>₹{item.amount}</Text>
              {renderArrow()}
            </View>
          </View>
        </View>
      </Card>
    )
  }

  const renderEmpty = () => (
    <View style={tw`flex-1 justify-center items-center mt-20 px-6`}>
      <Text style={tw`text-xl text-center text-gray-600 font-semibold`}>
        No categories found
      </Text>
      <Text style={tw`text-sm text-center text-gray-500 mt-2`}>
        Please initiate categories from the setup screen.
      </Text>
    </View>
  )

  const renderTabs = () => (
    <View style={tw`px-4 py-3`}>
      <View style={[tw`flex-row rounded-xl p-1`, { backgroundColor: '#E5E7EB' }]}>
        <TouchableOpacity
          onPress={() => setActiveTab('dashboard')}
          style={[
            tw`flex-1 py-2 rounded-lg items-center`,
            activeTab === 'dashboard' ? { backgroundColor: '#fff', elevation: 2 } : {},
          ]}
        >
          <Text style={[
            tw`text-sm font-semibold`,
            { color: activeTab === 'dashboard' ? '#1F2937' : '#6B7280' }
          ]}>Dashboard</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setActiveTab('graphs')}
          style={[
            tw`flex-1 py-2 rounded-lg items-center`,
            activeTab === 'graphs' ? { backgroundColor: '#fff', elevation: 2 } : {},
          ]}
        >
          <Text style={[
            tw`text-sm font-semibold`,
            { color: activeTab === 'graphs' ? '#1F2937' : '#6B7280' }
          ]}>Graphs</Text>
        </TouchableOpacity>
      </View>
    </View>
  )

  const formatYAxisLabel = (val: number) => {
    if (val >= 100000) return `₹${(val / 100000).toFixed(1)}L`
    if (val >= 1000) return `₹${(val / 1000).toFixed(1)}k`
    return `₹${Math.round(val)}`
  }

  const renderLineChart = () => {
    const isSavingsLoan = graphType === 'savings_vs_loan'
    const series1Label = isSavingsLoan ? 'Savings' : 'Income'
    const series2Label = isSavingsLoan ? 'Loan' : 'Expense'
    const series1Color = '#10B981'
    const series2Color = '#EF4444'

    const labels = graphPoints.map(p => p.label)
    const series1Values = graphPoints.map(p => p.series1)
    const series2Values = graphPoints.map(p => p.series2)

    const maxVal = Math.max(1, ...series1Values, ...series2Values)
    const yTicks = [maxVal, maxVal * 0.75, maxVal * 0.5, maxVal * 0.25, 0]

    // Ensure at least one non-zero value to prevent chart crash
    const safeSeries1 = series1Values.every(v => v === 0) ? series1Values.map(() => 0.01) : series1Values
    const safeSeries2 = series2Values.every(v => v === 0) ? series2Values.map(() => 0.01) : series2Values
    const chartWidth = Math.max(screenWidth - 104, labels.length * POINT_WIDTH)

    return (
      <View onTouchStart={() => selectedGraphPoint && setSelectedGraphPoint(null)}>
        {/* Graph Type Toggle */}
        <View style={tw`flex-row bg-gray-100 rounded-xl p-1 mb-3`}>
          <TouchableOpacity
            onPress={() => setGraphType('savings_vs_loan')}
            style={[
              tw`flex-1 py-2 rounded-lg items-center`,
              isSavingsLoan ? tw`bg-white` : null,
            ]}
          >
            <Text style={[tw`text-xs font-semibold`, { color: isSavingsLoan ? '#1F2937' : '#6B7280' }]}>
              Savings vs Loan
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setGraphType('income_vs_expense')}
            style={[
              tw`flex-1 py-2 rounded-lg items-center`,
              !isSavingsLoan ? tw`bg-white` : null,
            ]}
          >
            <Text style={[tw`text-xs font-semibold`, { color: !isSavingsLoan ? '#1F2937' : '#6B7280' }]}>
              Income vs Expense
            </Text>
          </TouchableOpacity>
        </View>

        {/* Granularity & Year Dropdowns */}
        <View style={tw`flex-row mb-3`}>
          <View style={tw`flex-1 mr-2 border border-gray-200 rounded-xl bg-gray-50 justify-center`}>
            <Picker
              selectedValue={granularity}
              onValueChange={(val: 'daily' | 'monthly' | 'yearly') => setGranularity(val)}
              style={{ height: 56, width: '100%' }}
              dropdownIconColor="#4B5563"
            >
              <Picker.Item label="Daily" value="daily" />
              <Picker.Item label="Monthly" value="monthly" />
              <Picker.Item label="Yearly" value="yearly" />
            </Picker>
          </View>

          {granularity !== 'yearly' && (
            <View style={tw`flex-1 border border-gray-200 rounded-xl bg-gray-50 justify-center`}>
              <Picker
                selectedValue={selectedYear}
                onValueChange={(val: number) => setSelectedYear(Number(val))}
                style={{ height: 56, width: '100%' }}
                enabled={availableYears.length > 0}
                dropdownIconColor="#4B5563"
              >
                {(availableYears.length > 0 ? availableYears : [selectedYear]).map(yr => (
                  <Picker.Item key={yr} label={String(yr)} value={yr} />
                ))}
              </Picker>
            </View>
          )}
        </View>

        {/* Fixed Legend */}
        <View style={tw`flex-row justify-center items-center mb-2`}>
          <View style={tw`flex-row items-center mr-4`}>
            <View style={[tw`w-3 h-3 rounded-full mr-1`, { backgroundColor: series1Color }]} />
            <Text style={tw`text-xs font-medium text-gray-700`}>{series1Label}</Text>
          </View>
          <View style={tw`flex-row items-center`}>
            <View style={[tw`w-3 h-3 rounded-full mr-1`, { backgroundColor: series2Color }]} />
            <Text style={tw`text-xs font-medium text-gray-700`}>{series2Label}</Text>
          </View>
        </View>

        {loadingMoreGraph ? (
          <View style={tw`flex-row items-center justify-center mb-1`}>
            <ActivityIndicator size="small" color="#2563EB" />
            <Text style={tw`text-xs text-gray-500 ml-2`}>Loading older data...</Text>
          </View>
        ) : null}

        {graphLoading ? (
          <View style={[tw`items-center justify-center`, { height: 220 }]}>
            <ActivityIndicator size="large" color="#2563EB" />
            <Text style={tw`text-xs text-gray-500 mt-2`}>Loading graph...</Text>
          </View>
        ) : graphPoints.length === 0 ? (
          <View style={[tw`items-center justify-center`, { height: 220 }]}>
            <Text style={tw`text-gray-400`}>No data available for selected filters</Text>
          </View>
        ) : (
          <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
            {/* Fixed Y-axis numbers */}
            <View
              style={{
                width: 52,
                height: 220,
                justifyContent: 'space-between',
                paddingTop: 12,
                paddingBottom: 34,
                paddingRight: 4,
                backgroundColor: '#ffffff',
                zIndex: 10,
              }}
            >
              {yTicks.map((tick, idx) => (
                <Text key={idx} style={{ fontSize: 10, color: '#6B7280', textAlign: 'right' }} numberOfLines={1}>
                  {formatYAxisLabel(tick)}
                </Text>
              ))}
            </View>

            {/* Horizontally scrollable lines & dates (backward scroll loads older pages) */}
            <ScrollView
              ref={chartScrollRef}
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ flex: 1 }}
              scrollEventThrottle={100}
              onScrollBeginDrag={() => selectedGraphPoint && setSelectedGraphPoint(null)}
              onContentSizeChange={() => {
                if (pendingScrollAdjustRef.current === 'end') {
                  pendingScrollAdjustRef.current = null
                  chartScrollRef.current?.scrollToEnd({ animated: false })
                } else if (typeof pendingScrollAdjustRef.current === 'number') {
                  const xOffset = pendingScrollAdjustRef.current
                  pendingScrollAdjustRef.current = null
                  chartScrollRef.current?.scrollTo({ x: xOffset, animated: false })
                }
              }}
              onScroll={(e) => {
                if (
                  e.nativeEvent.contentOffset.x <= 24 &&
                  hasMoreGraph &&
                  !loadingMoreGraph &&
                  !graphLoading
                ) {
                  fetchGraphData(graphPage + 1, true)
                }
              }}
            >
              <View style={{ position: 'relative' }}>
                <LineChart
                  data={{
                    labels,
                    datasets: [
                      {
                        data: safeSeries1,
                        color: () => series1Color,
                        strokeWidth: 2,
                      },
                      {
                        data: safeSeries2,
                        color: () => series2Color,
                        strokeWidth: 2,
                      },
                    ],
                  }}
                  width={chartWidth}
                  height={220}
                  fromZero
                  segments={4}
                  withHorizontalLabels={false}
                  withShadow={false}
                  bezier={labels.length > 1}
                  chartConfig={{
                    backgroundColor: '#ffffff',
                    backgroundGradientFrom: '#ffffff',
                    backgroundGradientTo: '#ffffff',
                    decimalPlaces: 0,
                    color: (opacity = 1) => `rgba(31, 41, 55, ${opacity})`,
                    labelColor: (opacity = 1) => `rgba(107, 114, 128, ${opacity})`,
                    style: { borderRadius: 16 },
                    propsForDots: { r: '3.5', strokeWidth: '1', stroke: '#fafafa' },
                  }}
                  onDataPointClick={({ index, value, dataset, x, y }) => {
                    const pt = graphPoints[index]
                    if (!pt) return
                    const isFirstSeries = dataset?.data?.[index] === safeSeries1[index] && pt.series1 === Math.round(value)
                    setSelectedGraphPoint({
                      label: pt.fullLabel,
                      series: isFirstSeries ? series1Label : series2Label,
                      value: isFirstSeries ? pt.series1 : pt.series2,
                      x,
                      y,
                    })
                  }}
                  style={{ borderRadius: 16, marginLeft: -48 }}
                />
                {selectedGraphPoint ? (
                  <View
                    pointerEvents="none"
                    style={{
                      position: 'absolute',
                      left: Math.min(Math.max(selectedGraphPoint.x - 48 - 36, 4), chartWidth - 48 - 90),
                      top: Math.max(selectedGraphPoint.y - 34, 4),
                      backgroundColor: '#1F2937',
                      paddingHorizontal: 8,
                      paddingVertical: 3,
                      borderRadius: 6,
                    }}
                  >
                    <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '600' }}>
                      ₹{selectedGraphPoint.value.toLocaleString('en-IN')}
                    </Text>
                  </View>
                ) : null}
              </View>
            </ScrollView>
          </View>
        )}
      </View>
    )
  }

  const pieData = useMemo(() => {
    const allCategories = [...topCategories, ...otherCategories]
    const total = allCategories.length
    return allCategories.map((cat, index) => {
      let color: string
      const categoryNameLower = cat.name.toLowerCase()

      if (categoryNameLower === 'loan') {
        color = '#EF4444'
      } else if (categoryNameLower === 'savings') {
        color = '#10B981'
      } else {
        color = generateColor(index, total)
      }

      return {
        name: cat.name.length > 6 ? cat.name.substring(0, 6) + '...' : cat.name,
        amount: cat.amount,
        color,
        legendFontColor: '#4B5563',
        legendFontSize: 12,
      }
    })
  }, [topCategories, otherCategories])

  const renderPieChart = () => {
    if (pieData.length === 0) {
      return (
        <View style={[tw`items-center justify-center`, { height: 200 }]}>
          <Text style={tw`text-gray-400`}>No category data available</Text>
        </View>
      )
    }

    return (
      <View onTouchStart={() => selectedGraphPoint && setSelectedGraphPoint(null)}>
        <Text style={tw`text-base font-bold text-gray-800 mb-3 px-1`}>Category Distribution</Text>
        <PieChart
          data={pieData}
          width={screenWidth - 40}
          height={220}
          chartConfig={{
            color: (opacity = 1) => `rgba(0, 0, 0, ${opacity})`,
          }}
          accessor="amount"
          backgroundColor="transparent"
          paddingLeft="15"
          absolute
        />
      </View>
    )
  }

  const renderGraphsTab = () => {
    return (
      <ScrollView
        style={tw`flex-1`}
        contentContainerStyle={tw`px-4 pb-10`}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={['#2563EB']}
          />
        }
      >
        <View style={[tw`bg-white rounded-2xl p-4 mb-4`, { elevation: 2 }]}>
          {renderLineChart()}
        </View>
        <View style={[tw`bg-white rounded-2xl p-4`, { elevation: 2 }]}>
          {renderPieChart()}
        </View>
      </ScrollView>
    )
  }

  const renderDashboardTab = () => {
    if (loading) {
      return (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', marginTop: -60 }}>
          <ActivityIndicator size="large" color="#2563EB" />
        </View>
      )
    }

    if (topCategories.length + otherCategories.length === 0) {
      return (
        <ScrollView
          contentContainerStyle={tw`flex-1`}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={['#2563EB']}
            />
          }
        >
          {renderEmpty()}
        </ScrollView>
      )
    }

    return (
      <>
        {topCategories.length > 0 && (
          <View style={tw`px-4 mb-3`}>
            <View style={tw`flex-row`}>
              {topCategories.map(renderCategoryCard)}
              {topCategories.length === 1 && <View style={tw`m-2 flex-1`} />}
            </View>
          </View>
        )}

        <ScrollView
          style={tw`flex-1`}
          contentContainerStyle={tw`pb-10 px-4`}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={['#2563EB']}
            />
          }
        >
          {otherCategories.length > 0 &&
            otherCategories.map((item) => (
              <View key={item._id}>{renderCategoryCard(item)}</View>
            ))}
        </ScrollView>
      </>
    )
  }

  return (
    <SafeAreaView style={tw`flex-1 bg-gray-100`}>
      {renderTabs()}
      {activeTab === 'dashboard' ? renderDashboardTab() : renderGraphsTab()}
      
      {/* AI Assistant FAB */}
      <TouchableOpacity
        onPress={() => navigation.navigate('Chat')}
        style={[
          tw`absolute bottom-6 right-6 w-14 h-14 rounded-full items-center justify-center bg-blue-600`,
          { elevation: 5, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.3, shadowRadius: 3 }
        ]}
      >
        <MaterialIcons name="auto-awesome" size={28} color="white" />
      </TouchableOpacity>
    </SafeAreaView>
  )
}
