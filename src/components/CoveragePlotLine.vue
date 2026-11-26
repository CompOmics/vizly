<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, useTemplateRef, watch, type PropType } from 'vue'
import * as d3 from 'd3'
import { useSharedZoomService } from '@/composables/SharedZoomService.js'
import { setHighlightedPeptideService } from '@/composables/HighlightedPeptide.js'

const { finalDomain, finalDomainSetter, lastUpdater, updateZone } = useSharedZoomService()
const { chosenPeptide, setPeptide } = setHighlightedPeptideService()

const props = defineProps({
    items: {
        type: Array as PropType<PeptideRange[]>,
        default: () => []
    },
    sequence: {
        type: String,
        default: ''
    }
})

const emits = defineEmits(['zoomed'])

const peptideCoverageLine = useTemplateRef('peptide-coverage-line')

const margin = { top: 12, right: 40, bottom: 15, left: 44 }
const chartHeight = 220

let svgRoot: d3.Selection<SVGSVGElement, unknown, null, undefined> | null = null
let svg: d3.Selection<SVGGElement, unknown, null, undefined> | null = null
let xScale: d3.ScaleLinear<number, number> | null = null
let currentXScale: d3.ScaleLinear<number, number> | null = null
let yScale: d3.ScaleLinear<number, number> | null = null
let zoomBehavior: d3.ZoomBehavior<Element, unknown> | null = null
let yAxisGroup: d3.Selection<SVGGElement, unknown, null, undefined> | null = null
let pathGroup: d3.Selection<SVGPathElement, CoveragePoint[], null, undefined> | null = null
let highlightRect: d3.Selection<SVGRectElement, unknown, null, undefined> | null = null
let tooltip: d3.Selection<HTMLDivElement, unknown, HTMLElement, unknown> | null = null
let verticalLine: d3.Selection<SVGGElement, unknown, null, undefined> | null = null
let dot: d3.Selection<SVGGElement, unknown, null, undefined> | null = null

interface CoveragePoint {
    position: number
    count: number
}

interface PeptideRange {
    peptide_start: number
    peptide_end: number
}

const coverageData = computed<CoveragePoint[]>(() => {
    const sequenceStr = props.sequence || ''
    const peptides = (props.items || []) as PeptideRange[]

    if (!sequenceStr.length) return []

    const counts = new Array(sequenceStr.length).fill(0)

    for (const peptide of peptides) {
        const start = Math.max(1, Number(peptide.peptide_start || 0))
        const end = Math.min(sequenceStr.length, Number(peptide.peptide_end || 0))

        if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) continue

        for (let index = start - 1; index < end; index += 1) {
            counts[index] += 1
        }
    }

    return counts.map((count: number, index: number) => ({
        position: index + 1,
        count
    }))
})

function clearChart() {
    if (peptideCoverageLine.value) {
        d3.select(peptideCoverageLine.value).selectAll('*').remove()
    }
    tooltip?.remove()

    svgRoot = null
    svg = null
    xScale = null
    yScale = null
    zoomBehavior = null
    yAxisGroup = null
    pathGroup = null
    highlightRect = null
    tooltip = null
    verticalLine = null
    currentXScale = null
    dot = null
}

function updateHighlightRegion(scale: d3.ScaleLinear<number, number> | null) {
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

function renderChart() {
    const target = peptideCoverageLine.value
    const data = coverageData.value

    clearChart()

    if (!target || !data.length) return

    const width = target.offsetWidth
    if (!width) return

    const innerWidth = width - margin.left - margin.right
    const innerHeight = chartHeight - margin.top - margin.bottom
    const maxCount = d3.max(data, (item) => item.count) || 0

    xScale = d3.scaleLinear()
        .domain([0.5, data.length + 0.5])
        .range([0, innerWidth])
    currentXScale = xScale

    yScale = d3.scaleLinear()
        .domain([0, Math.max(1, maxCount)])
        .nice()
        .range([innerHeight, 0])

    svgRoot = d3.select(target)
        .append('svg')
        .attr('width', width)
        .attr('height', chartHeight)
        .style('background-color', 'white')
        .style('overflow', 'visible')

    const defs = svgRoot.append('defs')
    defs.append('clipPath')
        .attr('id', 'peptide-coverage-line-clip')
        .append('rect')
        .attr('width', innerWidth)
        .attr('height', innerHeight)
    defs.append('clipPath')
        .attr('id', 'peptide-coverage-line-h-clip')
        .append('rect')
        .attr('x', 0).attr('y', -9999).attr('width', innerWidth).attr('height', 19998)

    svg = svgRoot.append('g')
        .attr('transform', `translate(${margin.left}, ${margin.top})`)

    const lineGenerator = d3.line<CoveragePoint>()
        .x((item) => xScale!(item.position))
        .y((item) => yScale!(item.count))
        .curve(d3.curveLinear)

    yAxisGroup = svg.append('g')
        .attr('class', 'y-axis')
        .call(d3.axisLeft(yScale).ticks(Math.min(6, Math.max(2, maxCount))))

    highlightRect = svg.append('rect')
        .attr('class', 'highlight-region')
        .attr('x', 0)
        .attr('y', -100)
        .attr('width', 0)
        .attr('height', chartHeight + 200)
        .attr('clip-path', 'url(#peptide-coverage-line-h-clip)')
        .style('fill', '#d8ecff')
        .style('opacity', 0)
        .style('pointer-events', 'none')

    pathGroup = svg.append('path')
        .datum(data)
        .attr('class', 'coverage-line')
        .attr('clip-path', 'url(#peptide-coverage-line-clip)')
        .attr('fill', 'none')
        .attr('stroke', '#1565c0')
        .attr('stroke-width', 2)
        .attr('stroke-linejoin', 'round')
        .attr('stroke-linecap', 'round')
        .attr('d', lineGenerator)

    svg.append('text')
        .attr('class', 'axis-label')
        .attr('transform', 'rotate(-90)')
        .attr('x', -innerHeight / 2)
        .attr('y', -margin.left + 14)
        .attr('text-anchor', 'middle')
        .text('Peptide count')

    const listenerRect = svg.append('rect')
        .attr('class', 'listener-rect')
        .attr('x', 0)
        .attr('y', 0)
        .attr('width', innerWidth)
        .attr('height', innerHeight)
        .style('fill', 'transparent')
        .style('pointer-events', 'all')

    zoomBehavior = d3.zoom<Element, unknown>()
        .scaleExtent([1, Math.max(1, data.length / 30)])
        .translateExtent([[0, 0], [innerWidth, innerHeight]])
        .extent([[0, 0], [innerWidth, innerHeight]])
        .on('zoom', (event) => zoomed(event, lineGenerator, data))
        .on('end', (event) => {
            if (event.sourceEvent !== null) {
                finalDomainSetter()
            }
        })

    tooltip = d3.select('body')
        .append('div')
        .attr('class', 'peptide-coverage-line-tooltip')
        .style('visibility', 'hidden')

    verticalLine = svg.append('g').style('visibility', 'hidden')
    verticalLine.append('line').attr('class', 'hover-line-coverage')

    dot = svg.append('g').attr('display', 'none')
    dot.append('circle').attr('r', 3).attr('fill', '#1565c0')

    listenerRect
        .on('mouseover', () => {
            dot!.attr('display', null)
            verticalLine!.style('visibility', 'visible')
        })
        .on('mousemove', (event: MouseEvent) => {
            if (!xScale || !yScale) return
            const currentX = d3.zoomTransform(event.currentTarget as Element).rescaleX(xScale)
            const [rawX] = d3.pointer(event)
            const pos = Math.round(currentX.invert(rawX))
            const clamped = Math.max(1, Math.min(data.length, pos))
            const point = data[clamped - 1]
            if (!point) return

            const residue = (props.sequence || '')[clamped - 1] || ''
            const xPx = currentX(point.position)
            const yPx = yScale(point.count)

            dot!.attr('transform', `translate(${xPx},${yPx})`)
            verticalLine!.select('line')
                .attr('x1', xPx).attr('x2', xPx)
                .attr('y1', 0).attr('y2', innerHeight)

            tooltip!
                .style('visibility', 'visible')
                .style('opacity', '0.9')
                .style('left', `${event.pageX + 12}px`)
                .style('top', `${event.pageY - 28}px`)
                .html(`<p>Position: ${point.position}</p><p>Residue: ${residue}</p><p>Peptide count: ${point.count}</p>`)
        })
        .on('click', (event: MouseEvent) => {
            if (!xScale) return
            const currentX = d3.zoomTransform(event.currentTarget as Element).rescaleX(xScale)
            const [rawX] = d3.pointer(event)
            const pos = Math.round(currentX.invert(rawX))
            const clamped = Math.max(1, Math.min(data.length, pos))
            setPeptide({ start: clamped, end: clamped })
        })
        .on('mouseout', () => {
            dot!.attr('display', 'none')
            verticalLine!.style('visibility', 'hidden')
            tooltip!.style('visibility', 'hidden').style('opacity', '0')
        })

    listenerRect.call(zoomBehavior)
    updateHighlightRegion(xScale)
}

function zoomed(
    event: d3.D3ZoomEvent<Element, unknown>,
    lineGenerator: d3.Line<CoveragePoint>,
    data: CoveragePoint[]
) {
    if (!svg || !xScale || !pathGroup) return

    const { transform, sourceEvent } = event
    const nextX = transform.rescaleX(xScale)
    currentXScale = nextX

    pathGroup.attr(
        'd',
        lineGenerator.x((item) => nextX(item.position))(data) || ''
    )
    updateHighlightRegion(nextX)

    if (sourceEvent !== null) {
        updateZone(nextX.domain(), peptideCoverageLine)
        emits('zoomed', event)
    }
}

watch(
    () => [props.sequence, props.items],
    () => {
        renderChart()
    },
    { deep: true }
)

watch(
    () => [chosenPeptide[0], chosenPeptide[1]],
    () => {
        updateHighlightRegion(currentXScale || xScale)
    }
)

watch(finalDomain, () => {
    if (!svgRoot || !xScale || !zoomBehavior || lastUpdater.value === peptideCoverageLine) return

    const domain = finalDomain
    if (!Array.isArray(domain) || domain.length !== 2) return

    const visibleWidth = xScale(domain[1]) - xScale(domain[0])
    if (!Number.isFinite(visibleWidth) || visibleWidth <= 0) return

    const innerWidth = xScale.range()[1] - xScale.range()[0]

    svgRoot.transition().duration(100).call(
        zoomBehavior.transform,
        d3.zoomIdentity
            .scale(innerWidth / visibleWidth)
            .translate(-xScale(domain[0]), 0)
    )
})

onMounted(() => {
    renderChart()
})

onBeforeUnmount(() => {
    clearChart()
})
</script>

<template lang="pug">
div
    div(id="peptide-coverage-line" ref="peptide-coverage-line" class="protein_block peptide-coverage-line")
</template>

<style lang="scss">
.peptide-coverage-line {
    position: relative;
    width: 100%;
}

.peptide-coverage-line .axis-label,
.peptide-coverage-line .x-axis,
.peptide-coverage-line .y-axis {
    font-size: 12px;
}

.peptide-coverage-line .coverage-line {
    vector-effect: non-scaling-stroke;
}

.peptide-coverage-line .highlight-region {
    fill: #d8ecff;
}

.hover-line-coverage {
    stroke: #bab6b6;
    stroke-width: 2px;
    stroke-dasharray: 3,3;
}

.peptide-coverage-line-tooltip {
    position: absolute;
    text-align: left;
    color: black;
    padding: 4px 6px;
    font-size: 12px;
    background-color: white;
    border: 1px solid #bbb;
    border-radius: 3px;
    pointer-events: none;
    box-shadow: 2px 2px 5px rgba(0,0,0,0.2);
    p { margin: 2px 0; }
}
</style>
