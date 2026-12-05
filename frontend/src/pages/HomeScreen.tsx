import React, { useEffect, useState, useCallback, useRef, useMemo } from 'react'
import {
  View,
  Text,
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  TouchableOpacity,
  Dimensions,
  StyleSheet,
} from 'react-native'
import { Picker } from '@react-native-picker/picker'
import { NativeStackScreenProps } from '@react-navigation/native-stack'
import { RootStackParamList } from '../router/MainRoutes'
import apiClient from '../axios/axiosInterceptor'
import { endpoints } from '../axios/endpoint'
import Toast from 'react-native-toast-message'
import { useDashboard } from '../context/DashboardContext'
import { LineChart, PieChart } from 'react-native-chart-kit'
import MaterialIcons from '@expo/vector-icons/MaterialIcons'
import { Ionicons } from '@expo/vector-icons'
import { colors, cardShadow, softShadow, formatINR } from '../theme/theme'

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

const generateColor = (index: number, total: number): string => {
  const palette = ['#4F46E5', '#0EA5E9', '#8B5CF6', '#EC4899', '#F59E0B', '#14B8A6', '#6366F1']
  if (index < palette.length) return palette[index]
  const hue = (index * 360 / Math.max(total, 1)) % 360
  return `hsl(${hue}, 70%, 50%)`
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
      const top = all.filter(
        (item: Category) =>
          item.name.toLowerCase() === 'savings' || item.name.toLowerCase() === 'loan'
      )

      top.sort((a: Category, b: Category) => {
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
          text2: 'Open menu to initialize categories',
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

  const totalBudget = useMemo(() => {
    const savings = topCategories.find(c => c.name.toLowerCase() === 'savings')?.amount || 0
    const restSum = otherCategories.reduce((sum, c) => sum + (c.amount || 0), 0)
    return savings + restSum
  }, [topCategories, otherCategories])

  const renderTrendBadge = (item: Category, isHero = false) => {
    if (!item.trend) return null
    const name = item.name.toLowerCase()
    const isSavings = name === 'savings'
    const isLoan = name === 'loan'
    const isUp = item.trend.direction === 'up'

    const isGood = isLoan ? !isUp : isUp
    const tintColor = isHero
      ? isGood ? '#6EE7B7' : '#FCA5A5'
      : isGood ? colors.emerald : colors.rose
    const bgColor = isHero
      ? 'rgba(255,255,255,0.14)'
      : isGood ? colors.emeraldSoft : colors.roseSoft

    return (
      <View style={[styles.trendBadge, { backgroundColor: bgColor }]}>
        <MaterialIcons
          name={isUp ? 'trending-up' : 'trending-down'}
          size={14}
          color={tintColor}
        />
      </View>
    )
  }

  const renderHeroSummary = () => {
    const savingsCat = topCategories.find(c => c.name.toLowerCase() === 'savings')
    const loanCat = topCategories.find(c => c.name.toLowerCase() === 'loan')

    return (
      <View style={[styles.heroCard, cardShadow]}>
        <View style={styles.heroHeader}>
          <View>
            <Text style={styles.heroLabel}>Total Available Balance</Text>
            <Text style={styles.heroAmount}>{formatINR(totalBudget)}</Text>
          </View>
          <View style={styles.heroIconWrap}>
            <Ionicons name="shield-checkmark" size={22} color="#C7D2FE" />
          </View>
        </View>

        <View style={styles.heroDivider} />

        <View style={styles.heroStatsRow}>
          <View style={styles.heroStatBox}>
            <View style={styles.heroStatTop}>
              <Text style={styles.heroStatLabel}>Savings</Text>
              {savingsCat ? renderTrendBadge(savingsCat, true) : null}
            </View>
            <Text style={styles.heroStatValue}>{formatINR(savingsCat?.amount || 0)}</Text>
          </View>

          <View style={styles.heroStatSpacer} />

          <View style={styles.heroStatBox}>
            <View style={styles.heroStatTop}>
              <Text style={styles.heroStatLabel}>Loan</Text>
              {loanCat ? renderTrendBadge(loanCat, true) : null}
            </View>
            <Text style={[styles.heroStatValue, { color: '#FCA5A5' }]}>
              {formatINR(loanCat?.amount || 0)}
            </Text>
          </View>
        </View>
      </View>
    )
  }

  const renderCategoryTile = (item: Category, index: number) => {
    const accent = generateColor(index, otherCategories.length)
    return (
      <View key={item._id} style={styles.tileWrapper}>
        <View style={[styles.categoryTile, softShadow]}>
          <View style={styles.tileTopRow}>
            <View style={[styles.tileAvatar, { backgroundColor: `${accent}18` }]}>
              <Text style={[styles.tileAvatarText, { color: accent }]}>
                {item.name.charAt(0).toUpperCase()}
              </Text>
            </View>
            {renderTrendBadge(item)}
          </View>

          <Text style={styles.tileName} numberOfLines={1}>
            {item.name}
          </Text>
          <Text style={styles.tileAmount}>{formatINR(item.amount)}</Text>
        </View>
      </View>
    )
  }

  const renderSegmentedTabs = () => (
    <View style={styles.tabContainer}>
      <View style={styles.tabBar}>
        <TouchableOpacity
          onPress={() => setActiveTab('dashboard')}
          activeOpacity={0.8}
          style={[styles.tabPill, activeTab === 'dashboard' && styles.tabPillActive]}
        >
          <Ionicons
            name="apps-outline"
            size={16}
            color={activeTab === 'dashboard' ? colors.primary : colors.textSecondary}
          />
          <Text style={[styles.tabText, activeTab === 'dashboard' && styles.tabTextActive]}>
            Overview
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => setActiveTab('graphs')}
          activeOpacity={0.8}
          style={[styles.tabPill, activeTab === 'graphs' && styles.tabPillActive]}
        >
          <Ionicons
            name="analytics-outline"
            size={16}
            color={activeTab === 'graphs' ? colors.primary : colors.textSecondary}
          />
          <Text style={[styles.tabText, activeTab === 'graphs' && styles.tabTextActive]}>
            Analytics
          </Text>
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
    const series1Color = colors.emerald
    const series2Color = colors.rose

    const labels = graphPoints.map(p => p.label)
    const series1Values = graphPoints.map(p => p.series1)
    const series2Values = graphPoints.map(p => p.series2)

    const maxVal = Math.max(1, ...series1Values, ...series2Values)
    const yTicks = [maxVal, maxVal * 0.75, maxVal * 0.5, maxVal * 0.25, 0]

    const safeSeries1 = series1Values.every(v => v === 0) ? series1Values.map(() => 0.01) : series1Values
    const safeSeries2 = series2Values.every(v => v === 0) ? series2Values.map(() => 0.01) : series2Values
    const chartWidth = Math.max(screenWidth - 104, labels.length * POINT_WIDTH)

    return (
      <View onTouchStart={() => selectedGraphPoint && setSelectedGraphPoint(null)}>
        <Text style={styles.sectionTitle}>Trend Analysis</Text>

        {/* Graph Type Toggle */}
        <View style={styles.segmentWrap}>
          <TouchableOpacity
            onPress={() => setGraphType('savings_vs_loan')}
            style={[styles.segmentBtn, isSavingsLoan && styles.segmentBtnActive]}
          >
            <Text style={[styles.segmentText, isSavingsLoan && styles.segmentTextActive]}>
              Savings vs Loan
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setGraphType('income_vs_expense')}
            style={[styles.segmentBtn, !isSavingsLoan && styles.segmentBtnActive]}
          >
            <Text style={[styles.segmentText, !isSavingsLoan && styles.segmentTextActive]}>
              Income vs Expense
            </Text>
          </TouchableOpacity>
        </View>

        {/* Granularity & Year Dropdowns */}
        <View style={styles.dropdownRow}>
          <View style={[styles.pickerBox, { marginRight: granularity !== 'yearly' ? 10 : 0 }]}>
            <Picker
              selectedValue={granularity}
              onValueChange={(val: 'daily' | 'monthly' | 'yearly') => setGranularity(val)}
              style={styles.pickerStyle}
              dropdownIconColor={colors.textSecondary}
            >
              <Picker.Item label="Daily" value="daily" />
              <Picker.Item label="Monthly" value="monthly" />
              <Picker.Item label="Yearly" value="yearly" />
            </Picker>
          </View>

          {granularity !== 'yearly' && (
            <View style={styles.pickerBox}>
              <Picker
                selectedValue={selectedYear}
                onValueChange={(val: number) => setSelectedYear(Number(val))}
                style={styles.pickerStyle}
                enabled={availableYears.length > 0}
                dropdownIconColor={colors.textSecondary}
              >
                {(availableYears.length > 0 ? availableYears : [selectedYear]).map(yr => (
                  <Picker.Item key={yr} label={String(yr)} value={yr} />
                ))}
              </Picker>
            </View>
          )}
        </View>

        {/* Fixed Legend */}
        <View style={styles.legendRow}>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: series1Color }]} />
            <Text style={styles.legendText}>{series1Label}</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: series2Color }]} />
            <Text style={styles.legendText}>{series2Label}</Text>
          </View>
        </View>

        {loadingMoreGraph ? (
          <View style={styles.loadingMoreRow}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={styles.loadingMoreText}>Loading older data...</Text>
          </View>
        ) : null}

        {graphLoading ? (
          <View style={styles.chartPlaceholder}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.loadingMoreText}>Loading graph...</Text>
          </View>
        ) : graphPoints.length === 0 ? (
          <View style={styles.chartPlaceholder}>
            <Ionicons name="bar-chart-outline" size={32} color={colors.textMuted} />
            <Text style={styles.emptyChartText}>No data available for selected filters</Text>
          </View>
        ) : (
          <View style={styles.chartBodyRow}>
            <View style={styles.yAxisColumn}>
              {yTicks.map((tick, idx) => (
                <Text key={idx} style={styles.yAxisTick} numberOfLines={1}>
                  {formatYAxisLabel(tick)}
                </Text>
              ))}
            </View>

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
                        strokeWidth: 2.5,
                      },
                      {
                        data: safeSeries2,
                        color: () => series2Color,
                        strokeWidth: 2.5,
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
                    backgroundColor: colors.surface,
                    backgroundGradientFrom: colors.surface,
                    backgroundGradientTo: colors.surface,
                    decimalPlaces: 0,
                    color: (opacity = 1) => `rgba(15, 23, 42, ${opacity})`,
                    labelColor: (opacity = 1) => `rgba(100, 116, 139, ${opacity})`,
                    style: { borderRadius: 16 },
                    propsForDots: { r: '3.5', strokeWidth: '1.5', stroke: '#ffffff' },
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
                    style={[
                      styles.tooltipPill,
                      {
                        left: Math.min(Math.max(selectedGraphPoint.x - 48 - 36, 4), chartWidth - 48 - 90),
                        top: Math.max(selectedGraphPoint.y - 34, 4),
                      },
                    ]}
                  >
                    <Text style={styles.tooltipText}>
                      {formatINR(selectedGraphPoint.value)}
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
        color = colors.rose
      } else if (categoryNameLower === 'savings') {
        color = colors.emerald
      } else {
        color = generateColor(index, total)
      }

      return {
        name: cat.name.length > 7 ? cat.name.substring(0, 6) + '...' : cat.name,
        amount: cat.amount,
        color,
        legendFontColor: colors.textSecondary,
        legendFontSize: 12,
      }
    })
  }, [topCategories, otherCategories])

  const renderPieChart = () => {
    if (pieData.length === 0) {
      return (
        <View style={styles.chartPlaceholder}>
          <Text style={styles.emptyChartText}>No category data available</Text>
        </View>
      )
    }

    return (
      <View>
        <Text style={styles.sectionTitle}>Category Distribution</Text>
        <PieChart
          data={pieData}
          width={screenWidth - 64}
          height={210}
          chartConfig={{
            color: (opacity = 1) => `rgba(15, 23, 42, ${opacity})`,
          }}
          accessor="amount"
          backgroundColor="transparent"
          paddingLeft="10"
          absolute
        />
      </View>
    )
  }

  const renderGraphsTab = () => (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={styles.scrollContent}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.primary]} />
      }
    >
      <View style={[styles.card, cardShadow, { marginBottom: 16 }]}>
        {renderLineChart()}
      </View>
      <View style={[styles.card, cardShadow]}>
        {renderPieChart()}
      </View>
    </ScrollView>
  )

  const renderDashboardTab = () => {
    if (loading) {
      return (
        <View style={styles.centerLoader}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      )
    }

    if (topCategories.length + otherCategories.length === 0) {
      return (
        <ScrollView
          contentContainerStyle={styles.emptyWrap}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.primary]} />
          }
        >
          <View style={[styles.emptyCard, softShadow]}>
            <View style={styles.emptyIcon}>
              <Ionicons name="wallet-outline" size={32} color={colors.primary} />
            </View>
            <Text style={styles.emptyTitle}>No Categories Yet</Text>
            <Text style={styles.emptySub}>
              Tap the menu icon in the top-right corner and choose Reset Data or Add New Categories to start tracking.
            </Text>
          </View>
        </ScrollView>
      )
    }

    return (
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.primary]} />
        }
      >
        {renderHeroSummary()}

        {otherCategories.length > 0 && (
          <View style={styles.categoriesHeader}>
            <Text style={styles.sectionTitle}>Expense Categories</Text>
            <Text style={styles.categoryCount}>{otherCategories.length} active</Text>
          </View>
        )}

        <View style={styles.grid}>
          {otherCategories.map((item, idx) => renderCategoryTile(item, idx))}
        </View>
      </ScrollView>
    )
  }

  return (
    <View style={styles.screen}>
      {renderSegmentedTabs()}
      {activeTab === 'dashboard' ? renderDashboardTab() : renderGraphsTab()}

      <TouchableOpacity
        onPress={() => navigation.navigate('Chat')}
        activeOpacity={0.85}
        style={[styles.aiFab, cardShadow]}
      >
        <MaterialIcons name="auto-awesome" size={20} color={colors.white} />
        <Text style={styles.aiFabText}>AI Assistant</Text>
      </TouchableOpacity>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  tabContainer: {
    paddingHorizontal: 18,
    paddingBottom: 12,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceAlt,
    borderRadius: 16,
    padding: 4,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tabPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    borderRadius: 12,
  },
  tabPillActive: {
    backgroundColor: colors.surface,
    ...softShadow,
  },
  tabText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
    marginLeft: 6,
  },
  tabTextActive: {
    color: colors.primary,
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingBottom: 96,
  },
  heroCard: {
    backgroundColor: '#1E1B4B',
    borderRadius: 24,
    padding: 20,
    marginBottom: 22,
  },
  heroHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  heroLabel: {
    color: '#C7D2FE',
    fontSize: 13,
    fontWeight: '500',
  },
  heroAmount: {
    color: colors.white,
    fontSize: 30,
    fontWeight: '800',
    marginTop: 4,
    letterSpacing: -0.5,
  },
  heroIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.12)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  heroDivider: {
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.14)',
    marginVertical: 16,
  },
  heroStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  heroStatBox: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 16,
    padding: 12,
  },
  heroStatSpacer: {
    width: 12,
  },
  heroStatTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  heroStatLabel: {
    color: '#C7D2FE',
    fontSize: 12,
    fontWeight: '600',
  },
  heroStatValue: {
    color: '#6EE7B7',
    fontSize: 18,
    fontWeight: '700',
  },
  trendBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  categoriesHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
    marginBottom: 8,
  },
  categoryCount: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textMuted,
    marginBottom: 8,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -6,
  },
  tileWrapper: {
    width: '50%',
    paddingHorizontal: 6,
    marginBottom: 12,
  },
  categoryTile: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  tileTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  tileAvatar: {
    width: 36,
    height: 36,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  tileAvatarText: {
    fontSize: 15,
    fontWeight: '800',
  },
  tileName: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
    marginBottom: 4,
  },
  tileAmount: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.text,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 24,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  segmentWrap: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceAlt,
    borderRadius: 12,
    padding: 3,
    marginBottom: 12,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    alignItems: 'center',
  },
  segmentBtnActive: {
    backgroundColor: colors.surface,
    ...softShadow,
  },
  segmentText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  segmentTextActive: {
    color: colors.primary,
  },
  dropdownRow: {
    flexDirection: 'row',
    marginBottom: 12,
  },
  pickerBox: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.bg,
    justifyContent: 'center',
  },
  pickerStyle: {
    height: 56,
    width: '100%',
    color: colors.text,
  },
  legendRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 10,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: 6,
  },
  legendText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  loadingMoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  loadingMoreText: {
    fontSize: 12,
    color: colors.textMuted,
    marginLeft: 8,
    marginTop: 4,
  },
  chartPlaceholder: {
    height: 220,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyChartText: {
    color: colors.textMuted,
    fontSize: 13,
    marginTop: 8,
  },
  chartBodyRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  yAxisColumn: {
    width: 52,
    height: 220,
    justifyContent: 'space-between',
    paddingTop: 12,
    paddingBottom: 34,
    paddingRight: 4,
    backgroundColor: colors.surface,
    zIndex: 10,
  },
  yAxisTick: {
    fontSize: 10,
    color: colors.textMuted,
    textAlign: 'right',
    fontWeight: '500',
  },
  tooltipPill: {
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
  centerLoader: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyWrap: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
  },
  emptyCard: {
    backgroundColor: colors.surface,
    borderRadius: 24,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  emptyIcon: {
    width: 60,
    height: 60,
    borderRadius: 20,
    backgroundColor: colors.primarySoft,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.text,
    marginBottom: 6,
  },
  emptySub: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
  },
  aiFab: {
    position: 'absolute',
    bottom: 24,
    right: 20,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primary,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderRadius: 28,
  },
  aiFabText: {
    color: colors.white,
    fontWeight: '700',
    fontSize: 14,
    marginLeft: 8,
  },
})
