<script setup lang="ts">
import { ref, watch, onMounted, useTemplateRef, type PropType } from 'vue'
import * as d3 from 'd3'
import { useSharedZoomService } from '@/composables/SharedZoomService.js'
import { setHighlightedPeptideService } from '@/composables/HighlightedPeptide.js'

const { finalDomain, finalDomainSetter, lastUpdater, updateZone } = useSharedZoomService()
const { setPeptide, chosenPeptide } = setHighlightedPeptideService()

const peptideCoverageGrouped = useTemplateRef('peptide-coverage-grouped')
const sequence = ref<string[] | null>(null)
const peptidesFormatted = ref<GroupedPeptide[] | null>(null)
let x, svg, zoom, tooltip, clickedPeptide = null
let highlightRect = null
let currentX = null
let xAxisGroup: d3.Selection<SVGGElement, unknown, null, undefined> | null = null
const margin = { top: 0, right: 40, bottom: 10, left: 44 }
const lineHeight = 11
const rowGap = 2
const tracksYOffset = 10
const trackTopPadding = 4
const trackBottomPadding = 0
let stackedRowCount = 1
let svg_width = 0, svg_height = 0, chart_width = 0, chart_height = 0

interface RawPeptide {
    peptide_sequence: string
    peptide_start: number
    peptide_end: number
    peptide_modification_position: number | null
    uniprot_position: number | null
    project_id: string | null
}

interface GroupedPeptide {
    peptide_sequence: string
    peptide_start: number
    peptide_end: number
    peptide_modification_position: number | null
    uniprot_position: number | null
    projects: string[]
    project_count: number
    y?: number
}

const props = defineProps({
    items: {
        type: Array as PropType<RawPeptide[]>,
        default: () => []
    },
    sequence: {
        type: String,
        default: ''
    },
    showXAxis: {
        type: Boolean,
        default: false
    },
    tooltipContent: {
        type: Function as PropType<(d: GroupedPeptide) => string>,
        default: null
    },
    peptideCap: {
        type: String as PropType<'round' | 'square'>,
        default: 'square'
    }
})

watch(
    () => [props.items, props.sequence, props.peptideCap],
    () => {
        setSequence()
        setPeptidesArray()
        setPlotParams()
        initPlot()
    },
    { deep: true }
)

watch(
    finalDomain,
    () => {
        if (lastUpdater.value !== peptideCoverageGrouped) {
            if (svg) {
                svg.transition().duration(100).call(zoom.transform, d3.zoomIdentity
                    .scale(chart_width / (x(finalDomain[1]) - x(finalDomain[0])))
                    .translate(-x(finalDomain[0]), 0))
            }
        }
    }
)

watch(
    () => [chosenPeptide[0], chosenPeptide[1]],
    () => {
        updateHighlightRegion(currentX || x)
    }
)

const updateHighlightRegion = (scale) => {
    if (!highlightRect || !scale) return

    const start = Number(chosenPeptide[0])
    const end = Number(chosenPeptide[1])

    if (!Number.isFinite(start) || !Number.isFinite(end) || start <= 0 || end <= 0) {
        highlightRect.style('opacity', 0)
        return
    }

    const rangeStart = Math.min(start, end)
    const rangeEnd = Math.max(start, end)
    const xStart = scale(rangeStart - 0.5)
    const xEnd = scale(rangeEnd + 0.5)

    highlightRect
        .attr('x', xStart)
        .attr('width', Math.max(1, xEnd - xStart))
        .style('opacity', 1)
}

const groupPeptides = (): GroupedPeptide[] => {
    const raw = (props.items || []) as RawPeptide[]
    const map = new Map<string, GroupedPeptide>()
    const projectSets = new Map<string, Set<string>>()

    for (const p of raw) {
        const key = `${p.peptide_sequence}|${p.peptide_start}|${p.peptide_end}|${p.peptide_modification_position}`
        if (!map.has(key)) {
            map.set(key, {
                peptide_sequence: p.peptide_sequence,
                peptide_start: p.peptide_start,
                peptide_end: p.peptide_end,
                peptide_modification_position: p.peptide_modification_position,
                uniprot_position: p.uniprot_position,
                projects: [],
                project_count: 0,
            })
            projectSets.set(key, new Set<string>())
        }
        const entry = map.get(key)!
        const projectSet = projectSets.get(key)!
        if (p.project_id && !projectSet.has(p.project_id)) {
            projectSet.add(p.project_id)
        }
    }

    for (const [key, entry] of map.entries()) {
        const projectSet = projectSets.get(key)
        entry.projects = projectSet ? Array.from(projectSet) : []
        entry.project_count = entry.projects.length
    }

    return Array.from(map.values())
}

const setPeptidesArray = (): void => {
    const grouped = groupPeptides().sort((left, right) => {
        if (left.peptide_start !== right.peptide_start) {
            return left.peptide_start - right.peptide_start
        }
        if (left.peptide_end !== right.peptide_end) {
            return left.peptide_end - right.peptide_end
        }
        return (left.peptide_modification_position || 0) - (right.peptide_modification_position || 0)
    })
    const rowEnds: number[] = []

    for (const peptide of grouped) {
        let rowIndex = rowEnds.findIndex(rowEnd => rowEnd < peptide.peptide_start)
        if (rowIndex === -1) {
            rowIndex = rowEnds.length
        }
        rowEnds[rowIndex] = peptide.peptide_end
        peptide.y = rowIndex
    }

    stackedRowCount = Math.max(1, rowEnds.length)
    peptidesFormatted.value = grouped
}

const setSequence = () => {
    sequence.value = props.sequence.split('')
}

const getTrackAreaHeight = () => {
    return Math.max(
        lineHeight,
        stackedRowCount * lineHeight + Math.max(0, stackedRowCount - 1) * rowGap
    )
}

const rowToY = (rowIndex: number) => {
    const rowStep = lineHeight + rowGap
    return rowIndex * rowStep + lineHeight / 2
}

const defaultTooltipContent = (d: GroupedPeptide): string => {
    const modPos = d.peptide_modification_position
    const modResidue = modPos != null
        ? d.peptide_sequence.substring(modPos - 1, modPos)
        : '-'
    const projectLinks = d.projects.map(pid =>
        `<a href="https://www.ebi.ac.uk/pride/archive/projects/${pid}" target="_blank">${pid}</a>`
    ).join(', ')
    return `
        <div class="close-btn">✕</div>
        <p>Sequence: ${d.peptide_sequence}</p>
        <p>Modification position: ${modPos ?? '-'}</p>
        <p>Modified residue: ${modResidue}</p>
        <div>Start: ${d.peptide_start}</div>
        <div>End: ${d.peptide_end}</div>
        <div class="project-list">Projects (${d.project_count}): ${projectLinks}</div>
    `
}

const setPlotParams = () => {
    svg_width = peptideCoverageGrouped.value.offsetWidth
    const trackAreaHeight = getTrackAreaHeight()
    const axisSpace = props.showXAxis ? 25 : 0
    svg_height = margin.top + tracksYOffset + trackTopPadding + trackAreaHeight + trackBottomPadding + margin.bottom + axisSpace
    chart_width = svg_width - margin.left - margin.right
    chart_height = svg_height - margin.top - margin.bottom - axisSpace
}

const clearClickedPeptideHighlight = () => {
    if (clickedPeptide) {
        clickedPeptide.style('opacity', 0)
        clickedPeptide = null
    }
}

const closeTooltip = () => {
    clearClickedPeptideHighlight()
    if (tooltip) {
        tooltip.transition()
            .duration(500)
            .style('visibility', 'hidden')
            .style('opacity', 0)
    }
}

const initPlot = () => {
    const xMax = sequence.value.length
    const xMin = 1
    const trackAreaHeight = getTrackAreaHeight()
    const trackTranslateY = tracksYOffset + trackTopPadding
    const maxProjectCount = Math.max(2, d3.max(peptidesFormatted.value, (d: GroupedPeptide) => d.project_count) || 2)
    const colorScale = d3.scaleLinear<string>()
        .domain([1, maxProjectCount])
        .range(['#3abbbb', '#1500ff'])
        .clamp(true)

    d3.select(peptideCoverageGrouped.value).selectAll('*').remove()

    x = d3.scaleLinear().domain([xMin - 0.5, xMax + 0.5]).range([0, chart_width])
    currentX = x

    zoom = d3.zoom()
        .scaleExtent([1, 4 / 120 * sequence.value.length])
        .translateExtent([[0, 0], [chart_width, chart_height]])
        .extent([[0, 0], [chart_width, chart_height]])
        .on('zoom', zoomed)
        .on('end', (event) => {
            if (event.sourceEvent !== null) finalDomainSetter()
        })

    tooltip = d3.select('body')
        .append('div')
        .attr('class', 'peptide-coverage-grouped-tooltip')
        .style('visibility', 'hidden')
        .style('pointer-events', 'auto')

    const svgEl = d3.select(peptideCoverageGrouped.value)
        .append('svg')
        .attr('width', svg_width)
        .attr('height', svg_height)
        .style('background-color', 'white')
        .style('overflow', 'visible')

    const defs = svgEl.append('defs')
    defs.append('clipPath')
        .attr('id', 'peptide-coverage-grouped-clip')
        .append('rect')
        .attr('width', chart_width)
        .attr('height', chart_height)
    defs.append('clipPath')
        .attr('id', 'peptide-coverage-grouped-h-clip')
        .append('rect')
        .attr('x', 0).attr('y', -9999).attr('width', chart_width).attr('height', 19998)

    svg = svgEl.append('g')
        .attr('transform', `translate(${margin.left}, ${margin.top})`)

    highlightRect = svg.append('rect')
        .attr('class', 'highlight-region')
        .attr('x', 0)
        .attr('y', -100)
        .attr('width', 0)
        .attr('height', svg_height + 200)
        .attr('clip-path', 'url(#peptide-coverage-grouped-h-clip)')
        .style('fill', '#d8ecff')
        .style('opacity', 0)
        .style('pointer-events', 'none')

    const listenerRect = svg.append('rect')
        .attr('class', 'listener-rect')
        .attr('x', 0)
        .attr('y', trackTranslateY)
        .attr('width', chart_width)
        .attr('height', trackAreaHeight)
        .style('opacity', 0)
        .call(zoom)
        .on('click', closeTooltip)

    // Peptide bars — color encodes project count
    const peptidesGroup = svg.insert('g', '.listener-rect')
        .attr('class', 'peptides-group')
        .attr('clip-path', 'url(#peptide-coverage-grouped-clip)')
        .attr('transform', `translate(0, ${trackTranslateY})`)

    peptidesGroup.selectAll('.peptide-line')
        .data(peptidesFormatted.value)
        .enter()
        .append('line')
        .attr('class', 'peptide-line')
        .attr('x1', (d: GroupedPeptide) => x(d.peptide_start - 0.3))
        .attr('x2', (d: GroupedPeptide) => x(d.peptide_end + 0.3))
        .attr('y1', (d: GroupedPeptide) => rowToY(d.y || 0))
        .attr('y2', (d: GroupedPeptide) => rowToY(d.y || 0))
        .attr('stroke', (d: GroupedPeptide) => colorScale(d.project_count))
        .attr('stroke-opacity', 1)
        // SVG has no literal "square" linecap that stays flush with x1/x2 — 'butt' is the
        // sharp-corner equivalent here, since 'square' would extend bars past their bounds.
        .attr('stroke-linecap', props.peptideCap === 'square' ? 'butt' : 'round')
        .attr('stroke-width', lineHeight)

    // Orange ticks for modification site
    const modifsGroup = svg.insert('g', '.listener-rect')
        .attr('class', 'modifs-group')
        .attr('clip-path', 'url(#peptide-coverage-grouped-clip)')
        .attr('transform', `translate(0, ${trackTranslateY})`)

    modifsGroup.selectAll('.mod-line')
        .data(peptidesFormatted.value.filter((d: GroupedPeptide) => d.peptide_modification_position != null))
        .enter()
        .append('line')
        .attr('class', 'mod-line')
        .attr('x1', (d: GroupedPeptide) => x(d.peptide_start + d.peptide_modification_position - 1.5))
        .attr('x2', (d: GroupedPeptide) => x(d.peptide_start + d.peptide_modification_position - 0.5))
        .attr('y1', (d: GroupedPeptide) => rowToY(d.y || 0))
        .attr('y2', (d: GroupedPeptide) => rowToY(d.y || 0))
        .attr('stroke', '#f43c09')
        .attr('stroke-width', lineHeight)

    // Transparent click target
    const transparentGroup = svg.append('g')
        .attr('class', 'transparent-group')
        .attr('clip-path', 'url(#peptide-coverage-grouped-clip)')
        .attr('transform', `translate(0, ${trackTranslateY})`)

    transparentGroup.selectAll('.transparent-line')
        .data(peptidesFormatted.value)
        .enter()
        .append('line')
        .attr('class', 'transparent-line')
        .attr('x1', (d: GroupedPeptide) => x(d.peptide_start - 0.3))
        .attr('x2', (d: GroupedPeptide) => x(d.peptide_end + 0.3))
        .attr('y1', (d: GroupedPeptide) => rowToY(d.y || 0))
        .attr('y2', (d: GroupedPeptide) => rowToY(d.y || 0))
        .attr('stroke', 'steelblue')
        .attr('stroke-width', lineHeight)
        .style('opacity', 0)
        .on('click', (event, d: GroupedPeptide) => {
            event.stopPropagation()
            closeTooltip()
            setPeptide(d)
            clickedPeptide = d3.select(event.currentTarget)
            clickedPeptide.style('opacity', 0.5)
            tooltip.transition()
                .duration(200)
                .style('visibility', 'visible')
                .style('opacity', 0.9)
            tooltip
                .style('left', event.pageX + 10 + 'px')
                .style('top', event.pageY - 60 + 'px')
                .html((props.tooltipContent ?? defaultTooltipContent)(d))
            tooltip.select('.close-btn')
                .on('click', (e) => {
                    e.stopPropagation()
                    closeTooltip()
                })
        })

    xAxisGroup = null
    if (props.showXAxis) {
        xAxisGroup = svg.append('g')
            .attr('class', 'x-axis')
            .attr('transform', `translate(0, ${chart_height})`)
            .style('pointer-events', 'none')
            .call(d3.axisBottom(x))
    }
    updateHighlightRegion(x)
}

const emits = defineEmits(['zoomed'])

const zoomed = (event) => {
    closeTooltip()
    const { transform, sourceEvent } = event
    const newX = transform.rescaleX(x)
    currentX = newX

    if (xAxisGroup) {
        xAxisGroup.call(d3.axisBottom(newX))
    }
    svg.selectAll('.peptide-line')
        .attr('x1', (d: GroupedPeptide) => newX(d.peptide_start - 0.3))
        .attr('x2', (d: GroupedPeptide) => newX(d.peptide_end + 0.3))
    svg.selectAll('.mod-line')
        .attr('x1', (d: GroupedPeptide) => newX(d.peptide_start + d.peptide_modification_position - 1.5))
        .attr('x2', (d: GroupedPeptide) => newX(d.peptide_start + d.peptide_modification_position - 0.5))
    svg.selectAll('.transparent-line')
        .attr('x1', (d: GroupedPeptide) => newX(d.peptide_start - 0.3))
        .attr('x2', (d: GroupedPeptide) => newX(d.peptide_end + 0.3))

    updateHighlightRegion(newX)

    if (sourceEvent !== null) {
        updateZone(newX.domain(), peptideCoverageGrouped)
        emits('zoomed', event)
    }
}

onMounted(() => {
    setSequence()
    setPeptidesArray()
    setPlotParams()
    initPlot()
})
</script>

<template lang="pug">
div
    div(ref="peptide-coverage-grouped" class="protein_block" style="z-index: 0; position: relative;")
</template>

<style lang="scss">
.peptide-coverage-grouped-tooltip {
    z-index: 1;
    position: absolute;
    text-align: left;
    color: black;
    width: auto;
    max-width: 360px;
    height: auto;
    padding: 2px;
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
    p:nth-of-type(1) {
        margin-top: 20px;
    }
    .project-list {
        max-height: 120px;
        overflow-y: auto;
        word-break: break-all;
    }
}

.highlight-region {
    fill: #d8ecff;
}
</style>
