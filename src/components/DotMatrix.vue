<script setup lang="ts">
import { onMounted, watch, computed, ref, useTemplateRef, type PropType } from 'vue'
import * as d3 from 'd3'
import { useSharedZoomService } from '@/composables/SharedZoomService.js'
import { setHighlightedPeptideService } from '@/composables/HighlightedPeptide.js'
import { defaultModificationColors } from '../utils/modificationColors'

const { finalDomain, finalDomainSetter, lastUpdater, updateZone } = useSharedZoomService()
const { setPeptide } = setHighlightedPeptideService()

interface ModificationRecord {
    project_id: string
    position: number
    unimod_classification?: string
    unimod_name?: string
    [key: string]: any
}

interface CircleData {
    project_id: string
    position: number
    rowIndex: number
    records: ModificationRecord[]
    classification: string | null
    isMixed: boolean
}

const mixedColor = '#bdc3c7'

const props = defineProps({
    sequence:         { type: String,                                                                                    required: true },
    modifications:    { type: Array as PropType<ModificationRecord[]>,                                                   required: true },
    filterByType:     { type: String as PropType<string | null>,                                                         default: null },
    filterByName:     { type: String as PropType<string | null>,                                                         default: null },
    showXAxis:        { type: Boolean,                                                                                   default: false },
    modificationColors: { type: Object as PropType<Record<string, string> | null>,                                       default: null },
    rowLabel:         { type: String,                                                                                    default: 'Row' },
    tooltipContent:   { type: Function as PropType<(records: ModificationRecord[], project: string, position: number) => string>, default: null },
})

const emits = defineEmits(['zoomed'])
const matrixContainer = useTemplateRef<HTMLDivElement>('matrix-container')

const rowHeight = 20
const circleRadius = 6
const margin = { top: 10, right: 40, bottom: 40, left: 120 }
let svg_width = 0, chart_width = 0, svg_height = 0
let x: d3.ScaleLinear<number, number>
let svg: any, zoom: any, tooltip: any, circlesGroup: any, badgesGroup: any
let xAxisGroup: d3.Selection<SVGGElement, unknown, null, undefined> | null = null
let circleData: CircleData[] = []

const selectedTypes = ref<string[]>([])
const selectedProjects = ref<string[]>([])
const projectSearch = ref('')

const activeColors = computed<Record<string, string>>(() => ({
    ...defaultModificationColors,
    ...(props.modificationColors ?? {}),
}))

const availableTypes = computed(() =>
    [...new Set((props.modifications as ModificationRecord[]).map(m => m.unimod_classification ?? 'Other'))].sort()
)

const availableProjects = computed(() =>
    [...new Set((props.modifications as ModificationRecord[]).map(m => m.project_id))].sort()
)

const filteredProjects = computed(() =>
    availableProjects.value.filter(p =>
        !projectSearch.value || p.toLowerCase().includes(projectSearch.value.toLowerCase())
    )
)

const toggleType = (type: string) => {
    const idx = selectedTypes.value.indexOf(type)
    if (idx === -1) selectedTypes.value.push(type)
    else selectedTypes.value.splice(idx, 1)
}

const clearFilters = () => {
    selectedTypes.value = []
    selectedProjects.value = []
    projectSearch.value = ''
}

const processedRows = computed(() => {
    let mods = [...(props.modifications as ModificationRecord[])]
    if (props.filterByType) mods = mods.filter(m => m.unimod_classification === props.filterByType)
    if (props.filterByName) mods = mods.filter(m => m.unimod_name === props.filterByName)
    if (selectedTypes.value.length) mods = mods.filter(m => selectedTypes.value.includes(m.unimod_classification ?? 'Other'))
    if (selectedProjects.value.length) mods = mods.filter(m => selectedProjects.value.includes(m.project_id))

    const byProject = new Map<string, ModificationRecord[]>()
    mods.forEach(m => {
        if (!byProject.has(m.project_id)) byProject.set(m.project_id, [])
        byProject.get(m.project_id)!.push(m)
    })
    return [...byProject.entries()]
        .map(([project_id, records]) => ({ project_id, modificationCount: records.length, records }))
        .sort((a, b) => b.modificationCount - a.modificationCount)
})

const buildCircleData = (): CircleData[] => {
    const result: CircleData[] = []
    processedRows.value.forEach((row, rowIndex) => {
        const byPosition = new Map<number, ModificationRecord[]>()
        row.records.forEach(m => {
            if (!byPosition.has(m.position)) byPosition.set(m.position, [])
            byPosition.get(m.position)!.push(m)
        })
        byPosition.forEach((records, position) => {
            const classifications = [...new Set(records.map(r => r.unimod_classification ?? 'Other'))]
            const isMixed = classifications.length > 1
            result.push({
                project_id: row.project_id,
                position,
                rowIndex,
                records,
                classification: isMixed ? null : (classifications[0] ?? 'Other'),
                isMixed,
            })
        })
    })
    return result
}

const getColor = (d: CircleData): string => {
    if (d.isMixed) return mixedColor
    return activeColors.value[d.classification ?? 'Other'] ?? '#95a5a6'
}

const rowY = (rowIndex: number): number => margin.top + rowIndex * rowHeight + rowHeight / 2

const closeTooltip = () => {
    if (tooltip) tooltip.transition().duration(500).style('visibility', 'hidden').style('opacity', 0)
}

const formatFieldName = (key: string): string =>
    key.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())

const defaultTooltipHtml = (records: ModificationRecord[], project: string, position: number): string => {
    const residue = props.sequence?.[position - 1] ?? '?'
    const skipFields = new Set(['project_id', 'position'])
    const seen = new Set<string>()
    const uniqueRecords = records.filter(r => {
        const key = JSON.stringify(
            Object.entries(r).filter(([k]) => !skipFields.has(k)).sort(([a], [b]) => a.localeCompare(b))
        )
        if (seen.has(key)) return false
        seen.add(key)
        return true
    })
    const columns = [...new Set(uniqueRecords.flatMap(r => Object.keys(r)))].filter(k => !skipFields.has(k))
    const headerCells = columns.map(c => `<th>${formatFieldName(c)}</th>`).join('')
    const rows = uniqueRecords.map(r =>
        `<tr>${columns.map(c => `<td>${r[c] ?? '—'}</td>`).join('')}</tr>`
    ).join('')
    return `
        <div class="close-btn">✕</div>
        <p><strong>Position ${position} (${residue})</strong></p>
        <p>${project}</p>
        <table class="mod-matrix-table">
            <thead><tr>${headerCells}</tr></thead>
            <tbody>${rows}</tbody>
        </table>
    `
}

const setPlotParams = () => {
    if (!matrixContainer.value) return
    const axisSpace = props.showXAxis ? 25 : 0
    svg_width = matrixContainer.value.offsetWidth
    chart_width = svg_width - margin.left - margin.right
    svg_height = margin.top + processedRows.value.length * rowHeight + margin.bottom + axisSpace
}

const initPlot = () => {
    if (!matrixContainer.value || !props.sequence || processedRows.value.length === 0) return

    circleData = buildCircleData()
    const xMax = props.sequence.length

    x = d3.scaleLinear().domain([0.5, xMax + 0.5]).range([0, chart_width])

    zoom = d3.zoom()
        .scaleExtent([1, (4 / 120) * xMax])
        .translateExtent([[0, 0], [chart_width, svg_height]])
        .extent([[0, 0], [chart_width, svg_height]])
        .on('zoom', zoomed)
        .on('end', (event: any) => {
            if (event.sourceEvent !== null) finalDomainSetter()
        })

    tooltip = d3.select('body')
        .append('div')
        .attr('class', 'mod-matrix-tooltip')
        .style('visibility', 'hidden')
        .style('pointer-events', 'auto')

    d3.select(matrixContainer.value).selectAll('*').remove()

    const svgEl = d3.select(matrixContainer.value)
        .append('svg')
        .attr('width', svg_width)
        .attr('height', svg_height)
        .style('background-color', 'white')
        .style('overflow', 'visible')

    svgEl.append('defs')
        .append('clipPath').attr('id', 'matrix-clip')
        .append('rect').attr('width', chart_width).attr('height', svg_height)

    // Y-axis project labels (left of chart area)
    const labelsGroup = svgEl.append('g')
    processedRows.value.forEach((row, i) => {
        labelsGroup.append('text')
            .attr('x', margin.left - 8)
            .attr('y', rowY(i))
            .attr('text-anchor', 'end')
            .attr('dominant-baseline', 'middle')
            .attr('font-size', '11px')
            .attr('fill', '#333')
            .text(row.project_id)
    })

    svg = svgEl.append('g').attr('transform', `translate(${margin.left}, 0)`)

    // Alternating row backgrounds
    processedRows.value.forEach((_, i) => {
        svg.append('rect')
            .attr('x', 0).attr('y', margin.top + i * rowHeight)
            .attr('width', chart_width).attr('height', rowHeight)
            .attr('fill', i % 2 === 0 ? '#f7f8fa' : 'white')
    })

    // Invisible rect capturing zoom + background click
    svg.append('rect')
        .attr('class', 'listener-rect')
        .attr('x', 0).attr('y', 0)
        .attr('width', chart_width).attr('height', svg_height)
        .style('opacity', 0)
        .call(zoom)
        .on('click', closeTooltip)

    // Modification circles
    circlesGroup = svg.append('g').attr('class', 'circles-group').attr('clip-path', 'url(#matrix-clip)')
    circlesGroup.selectAll('.mod-circle')
        .data(circleData)
        .enter()
        .append('circle')
        .attr('class', 'mod-circle')
        .attr('cx', (d: CircleData) => x(d.position))
        .attr('cy', (d: CircleData) => rowY(d.rowIndex))
        .attr('r', circleRadius)
        .attr('fill', (d: CircleData) => getColor(d))
        .style('cursor', 'pointer')
        .on('click', (event: MouseEvent, d: CircleData) => {
            event.stopPropagation()
            setPeptide({ start: d.position, end: d.position })
            const html = props.tooltipContent
                ? props.tooltipContent(d.records, d.project_id, d.position)
                : defaultTooltipHtml(d.records, d.project_id, d.position)
            tooltip.transition().duration(200)
                .style('visibility', 'visible').style('opacity', 0.9).style('z-index', 2)
            tooltip
                .style('left', (event.pageX + 10) + 'px')
                .style('top', (event.pageY - 60) + 'px')
                .html(html)
            tooltip.select('.close-btn')
                .on('click', (e: MouseEvent) => { e.stopPropagation(); closeTooltip() })
        })

    // Count badges on multi-modification circles
    badgesGroup = svg.append('g').attr('class', 'badges-group').attr('clip-path', 'url(#matrix-clip)')
    badgesGroup.selectAll('.mod-badge')
        .data(circleData.filter(d => d.records.length > 1))
        .enter()
        .append('text')
        .attr('class', 'mod-badge')
        .attr('x', (d: CircleData) => x(d.position))
        .attr('y', (d: CircleData) => rowY(d.rowIndex))
        .attr('text-anchor', 'middle')
        .attr('dominant-baseline', 'middle')
        .attr('font-size', '8px')
        .attr('font-weight', 'bold')
        .attr('fill', 'white')
        .attr('pointer-events', 'none')
        .text((d: CircleData) => d.records.length)

    xAxisGroup = null
    if (props.showXAxis) {
        xAxisGroup = svg.append('g')
            .attr('class', 'x-axis')
            .attr('transform', `translate(0, ${svg_height - margin.bottom})`)
            .style('pointer-events', 'none')
            .call(d3.axisBottom(x))
    }
}

const zoomed = (event: any) => {
    closeTooltip()
    const { transform, sourceEvent } = event
    const newX = transform.rescaleX(x)

    circlesGroup?.selectAll('.mod-circle').attr('cx', (d: CircleData) => newX(d.position))
    badgesGroup?.selectAll('.mod-badge').attr('x', (d: CircleData) => newX(d.position))
    if (xAxisGroup) xAxisGroup.call(d3.axisBottom(newX))

    if (sourceEvent !== null) {
        updateZone(newX.domain(), matrixContainer)
        emits('zoomed', event)
    }
}

watch(finalDomain, () => {
    if (lastUpdater.value !== matrixContainer) {
        if (svg && zoom && x) {
            svg.transition().duration(100).call(zoom.transform, d3.zoomIdentity
                .scale(chart_width / (x(finalDomain[1]) - x(finalDomain[0])))
                .translate(-x(finalDomain[0]), 0))
        }
    }
})

watch(
    () => [props.modifications, props.filterByType, props.filterByName],
    () => { setPlotParams(); initPlot() },
    { deep: true }
)

watch([selectedTypes, selectedProjects], () => { setPlotParams(); initPlot() }, { deep: true })

onMounted(() => {
    setPlotParams()
    initPlot()
})
</script>
<template lang="pug">
div.mod-matrix-wrapper
  div.mod-matrix-filters
    div.mod-filter-section
      span.mod-filter-label Modification type
      div.mod-filter-chips
        button.mod-filter-chip(
          v-for="t in availableTypes"
          :key="t"
          :class="{ active: selectedTypes.includes(t) }"
          :style="{ '--chip-color': activeColors[t] ?? '#95a5a6' }"
          @click="toggleType(t)"
        ) {{ t }}
    div.mod-filter-section
      span.mod-filter-label {{ rowLabel }}
      input.mod-filter-search(v-model="projectSearch" placeholder="Search…")
      div.mod-filter-project-list
        label.mod-filter-project-item(v-for="p in filteredProjects" :key="p")
          input(type="checkbox" :value="p" v-model="selectedProjects")
          span {{ p }}
    button.mod-filter-clear(
      v-if="selectedTypes.length || selectedProjects.length"
      @click="clearFilters"
    ) Clear filters
  div(ref="matrix-container" class="modification-matrix")
</template>
<style lang="scss">
.mod-matrix-wrapper {
    display: flex;
    flex-direction: column;
    gap: 8px;
}
.mod-matrix-filters {
    display: flex;
    flex-wrap: wrap;
    gap: 16px;
    align-items: flex-start;
    padding: 8px 10px;
    background: #f7f8fa;
    border: 1px solid #e2e8f0;
    border-radius: 6px;
    font-size: 12px;
}
.mod-filter-section {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 140px;
    max-width: 320px;
    flex: 1;
}
.mod-filter-label {
    font-weight: 600;
    font-size: 11px;
    color: #475569;
    text-transform: uppercase;
    letter-spacing: 0.04em;
}
.mod-filter-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
}
.mod-filter-chip {
    padding: 2px 9px;
    border-radius: 12px;
    border: 1.5px solid var(--chip-color, #95a5a6);
    background: white;
    color: var(--chip-color, #95a5a6);
    cursor: pointer;
    font-size: 11px;
    line-height: 1.6;
    transition: background 0.12s, color 0.12s;
    &.active {
        background: var(--chip-color, #95a5a6);
        color: white;
    }
    &:hover:not(.active) {
        background: #f1f5f9;
    }
}
.mod-filter-search {
    padding: 3px 7px;
    border: 1px solid #cbd5e1;
    border-radius: 4px;
    font-size: 11px;
    width: 100%;
    box-sizing: border-box;
}
.mod-filter-project-list {
    max-height: 130px;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 1px;
    border: 1px solid #e2e8f0;
    border-radius: 4px;
    padding: 4px;
    background: white;
}
.mod-filter-project-item {
    display: flex;
    align-items: center;
    gap: 5px;
    padding: 1px 3px;
    border-radius: 3px;
    cursor: pointer;
    font-size: 11px;
    &:hover { background: #f1f5f9; }
    input { margin: 0; cursor: pointer; }
}
.mod-filter-clear {
    align-self: flex-end;
    padding: 3px 10px;
    border: 1px solid #94a3b8;
    border-radius: 4px;
    background: white;
    color: #64748b;
    cursor: pointer;
    font-size: 11px;
    &:hover { background: #f1f5f9; }
}
.mod-matrix-tooltip {
    z-index: 1;
    position: absolute;
    text-align: left;
    color: black;
    width: auto;
    height: auto;
    padding: 6px;
    font-size: 12px;
    background-color: rgb(191, 202, 241);
    border: 1px solid black;
    border-radius: 3px;
    pointer-events: none;
    box-shadow: 2px 2px 5px rgba(0, 0, 0, 0.3);
    .close-btn {
        position: absolute;
        top: 5px;
        right: 10px;
        cursor: pointer;
        font-weight: bold;
        font-size: 16px;
        line-height: 1;
        padding: 0 4px;
    }
    p:first-of-type { margin-top: 20px; }
    .mod-matrix-table {
        border-collapse: collapse;
        margin-top: 6px;
        font-size: 11px;
        th, td {
            border: 1px solid rgba(0, 0, 0, 0.2);
            padding: 2px 5px;
            text-align: left;
            white-space: nowrap;
        }
        th { background-color: rgba(0, 0, 0, 0.08); font-weight: bold; }
    }
}
</style>
