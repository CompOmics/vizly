<script setup lang="ts">
import { onMounted, ref, watch, useTemplateRef, type PropType } from 'vue'
import * as d3 from 'd3'
import { useSharedZoomService } from '@/composables/SharedZoomService.js'
import { setHighlightedPeptideService } from '@/composables/HighlightedPeptide.js'
const { sharedZoom, finalDomain, finalDomainSetter, lastUpdater, updateZone } = useSharedZoomService()
const { chosenPeptide, setPeptide, clearPeptide } = setHighlightedPeptideService()

const mutations = useTemplateRef('mutations-block')
const props = defineProps({
    sequence: String,
    mutations: Array<any>, // TODO change type to morespecific
    showXAxis: {
        type: Boolean,
        default: false
    },
    colorByField: {
        type: String,
        default: null
    },
    colorMap: {
        type: Object as PropType<Record<string, string> | null>,
        default: null
    },
    tooltipContent: {
        type: Function as PropType<(entries: MutationEntry[], position: number) => string>,
        default: null
    },
    // give every distinct value of this field its own horizontal lane (e.g. 'clinical_significance'); null = single row
    laneField: {
        type: String,
        default: null
    },
    // lane order (top to bottom); values not listed follow in order of first appearance
    laneOrder: {
        type: Array as PropType<string[] | null>,
        default: null
    },
    laneHeight: {
        type: Number,
        default: 20
    },
    // draw the selected-peptide band inside this chart; turn off when a TrackHighlight overlay is used
    highlight: {
        type: Boolean,
        default: true
    }
})
interface MutationEntry {
    mutation_position: number
    wild_type?: string
    mutated_type?: string
    [key: string]: any
}

let x, y, svg, xAxis, yAxis, zoom, tooltip, mutationSites
let highlightRect, clickLine
let xAxisGroup: d3.Selection<SVGGElement, unknown, null, undefined> | null = null
let currentX = null
let lanes: string[] = []
const laneIndex = new Map<string, number>()
const laneOf = (d: MutationEntry): string => String(d[props.laneField as string] ?? 'Other')
let mutationsByPosition = new Map<number, MutationEntry[]>()
const margin = { top: 5, right: 40, bottom: 0, left: 44 }
let svg_width=0, svg_height=0, chart_width=0, chart_height=0, moveXaxis=0

watch(
    finalDomain,
    () => {
        if (lastUpdater.value !== mutations) {
            console.log('finalDomain', finalDomain)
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
    if (!highlightRect || !scale || !props.highlight) return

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
onMounted (() => {
    console.log('mutations',props.mutations)
    mutationsByPosition = d3.rollup(
        (props.mutations || []) as MutationEntry[],
        values => values,
        d => d.mutation_position
    )
    setPlotParams()
    initPlot()
})

const isMultipleMutationPosition = (position: number) => {
    return (mutationsByPosition.get(position)?.length || 0) > 1
}

const getMutationColor = (d: MutationEntry): string => {
    // in lane mode every dot is coloured by its own value, since one position can appear in several lanes
    if (props.laneField && props.colorByField && props.colorMap) {
        const val = d[props.colorByField]
        return val !== undefined ? (props.colorMap[String(val)] ?? '#888888') : '#888888'
    }
    if (props.colorByField && props.colorMap) {
        const entries = mutationsByPosition.get(d.mutation_position) || []
        const val = entries[0]?.[props.colorByField]
        return val !== undefined ? (props.colorMap[String(val)] ?? '#888888') : '#888888'
    }
    return isMultipleMutationPosition(d.mutation_position) ? '#6a1b9a' : 'red'
}

const formatFieldName = (key: string): string =>
    key.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())

const defaultTooltipHtml = (position: number): string => {
    const entries = mutationsByPosition.get(position) || []
    const allKeys = entries.length > 0
        ? [...new Set(entries.flatMap(e => Object.keys(e).filter(k => k !== 'mutation_position')))]
        : []

    if (entries.length === 1) {
        const m = entries[0]
        return `
            <div class="close-btn">✕</div>
            <p><strong>Position: ${position}</strong></p>
            ${allKeys.map(k => `<p>${formatFieldName(k)}: ${m[k] ?? '—'}</p>`).join('')}
        `
    }

    const tableRows = entries.map(m =>
        `<tr>${allKeys.map(k => `<td>${m[k] ?? '—'}</td>`).join('')}</tr>`
    ).join('')

    return `
        <div class="close-btn">✕</div>
        <p><strong>Position: ${position}</strong></p>
        <p>${entries.length} mutations at this position</p>
        <table class="mutation-table">
            <thead><tr>${allKeys.map(k => `<th>${formatFieldName(k)}</th>`).join('')}</tr></thead>
            <tbody>${tableRows}</tbody>
        </table>
    `
}
const closeTooltip = () => {
    if (tooltip) {
        tooltip.transition()
            .duration(500)
            .style('visibility', 'hidden')
            .style('opacity', 0)
        d3.selectAll('.mutation-site')
            .attr('r', 5)
    }
    if (clickLine) {
        clickLine.style('visibility', 'hidden')
    }
}

const emits = defineEmits(['zoomed'])

const setPlotParams = () => {
    svg_width = mutations.value.offsetWidth
    lanes = []
    laneIndex.clear()
    if (props.laneField) {
        const present = new Set((props.mutations || []).map(laneOf))
        lanes = [...(props.laneOrder ?? []).filter(l => present.has(l)), ...[...present].filter(l => !(props.laneOrder ?? []).includes(l))]
        lanes.forEach((l, i) => laneIndex.set(l, i))
    }
    // one row of 20px normally, one laneHeight-tall row per lane in lane mode
    chart_height = lanes.length ? lanes.length * props.laneHeight : 20
    svg_height = chart_height + margin.top + (props.showXAxis ? 25 : 0)
    chart_width = svg_width - margin.left - margin.right,
    moveXaxis = 0;
}
const initPlot = () => {
    // minimum and maximum x axis values
    let xMax = props.sequence.length,
        xMin = 1;
    x = d3.scaleLinear()
        .domain([xMin - 0.5, xMax + 0.5])
        .range([0, chart_width])
    y = d3.scaleLinear()
        .domain([0, 0])
        .range([chart_height - margin.bottom, margin.top])
    zoom = d3.zoom()
        .scaleExtent([1, 4/120*props.sequence.length]) //1,50
        .translateExtent([[0,0],[chart_width, chart_height]])
        .extent([[0,0],[chart_width, chart_height]])
        .on('zoom', zoomed)
        .on('end', (event) => {
            // console.log('zoom end', event)
            const { sourceEvent } = event
            if(sourceEvent !== null) {
                finalDomainSetter()
            }
        });
    tooltip = d3
        .select('body')
        .append('div')
        .attr('class', 'mutations-tooltip')
        .style('visibility', 'hidden')
        .style('pointer-events', 'auto')

    d3.select(mutations.value).selectAll('*').remove()
    currentX = null
    const svgEl = d3.select(mutations.value)
        .append('svg')
        .attr('width', svg_width)
        .attr('height', svg_height)
        .style("background-color", "white")
        .style("overflow", "visible")

    const defs = svgEl.append('defs')
    defs.append('clipPath')
        .attr('id', 'mutations-clip')
        .append('rect')
        .attr('width', chart_width)
        .attr('height', chart_height + margin.top)
    defs.append('clipPath')
        .attr('id', 'mutations-h-clip')
        .append('rect')
        .attr('x', 0).attr('y', -9999).attr('width', chart_width).attr('height', 19998)

    svg = svgEl.append("g")
        .attr("transform", `translate(${margin.left}, ${margin.top})`)

    // xAxis = svg.append('g')
    //     .attr('transform', `translate(0, ${chart_height})`)
    //     .call(d3.axisBottom(x))
    currentX = x

    highlightRect = svg.append('rect')
        .attr('class', 'highlight-region')
        .attr('x', 0)
        .attr('y', -100)
        .attr('width', 0)
        .attr('height', svg_height + 200)
        .attr('clip-path', 'url(#mutations-h-clip)')
        .style('fill', '#d8ecff')
        .style('opacity', 0)
        .style('pointer-events', 'none')

    clickLine = svg.append('line')
        .attr('class', 'mutation-click-line')
        .attr('y1', -margin.top)
        .attr('y2', chart_height + margin.top)
        .style('visibility', 'hidden')

    // a faint guide line through the middle of every lane, in the lane's colour
    svg.append('g')
        .attr('class', 'lane-guides')
        .style('pointer-events', 'none')
        .selectAll('line')
        .data(lanes)
        .enter()
        .append('line')
        .attr('x1', 0)
        .attr('x2', chart_width)
        .attr('y1', (_l, i) => (i + 0.5) * props.laneHeight)
        .attr('y2', (_l, i) => (i + 0.5) * props.laneHeight)
        .style('stroke', l => (props.colorMap && props.colorMap[l]) || '#bbbbbb')
        .style('stroke-opacity', 0.3)
        .style('stroke-width', 1)
        .append('title')
        .text(l => l)

    const listenerRect = svg.append('rect')
        .attr('class','listener-rect')
        .attr('x', 0)
        .attr('y', -margin.top)
        .attr('width', chart_width)
        .attr('height', chart_height)
        .style('opacity', 0)
        .call(zoom)
        // .on('click', closeTooltip)
    const mutationsGroup = svg.append('g')
        .attr('class', 'mutations-group')
        .attr('clip-path', 'url(#mutations-clip)')
        .attr('transform', `translate(0,0)`)
    mutationSites = mutationsGroup
        .selectAll('.mutation-site')
        .data(props.mutations)
        .enter()
        .append('circle')
        .attr('class', 'mutation-site')
        .attr('r', 5)
        .attr('cx', d => x(d.mutation_position))
        .attr('cy', (d: MutationEntry) => lanes.length ? ((laneIndex.get(laneOf(d)) ?? 0) + 0.5) * props.laneHeight : 10)
        .style('fill', (d: MutationEntry) => getMutationColor(d))
        .on('click', (event, d) => {
            event.stopPropagation()
            setPeptide({ start: d.mutation_position, end: d.mutation_position })
            const xPx = (currentX || x)(d.mutation_position)
            clickLine
                .attr('x1', xPx).attr('x2', xPx)
                .style('visibility', 'visible')
            d3.select(event.currentTarget)
                .attr('r', 10)
            tooltip.transition()
                .duration(200)
                .style('visibility', 'visible')
                .style('opacity', 0.9)
                .style('z-index', 2)
            tooltip
                .style('left', event.pageX + 'px')
                .style('top', event.pageY - 28 + 'px')
                .html(props.tooltipContent
                    ? props.tooltipContent(mutationsByPosition.get(d.mutation_position) || [], d.mutation_position)
                    : defaultTooltipHtml(d.mutation_position))
            tooltip.select('.close-btn')
                .on('click', (e) => {
                    e.stopPropagation()
                    closeTooltip()
                    clearPeptide() // closing the tooltip also removes the highlight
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
const zoomed = (event) => {
    closeTooltip()
    const { transform, sourceEvent } = event
    const newX = transform.rescaleX(x)
    currentX = newX
    mutationSites.attr('cx', d => newX(d.mutation_position))
    if (xAxisGroup) {
        xAxisGroup.call(d3.axisBottom(newX))
    }
    updateHighlightRegion(newX)
    if(sourceEvent !== null) {
        updateZone(newX.domain(), mutations)
        emits('zoomed', event)
    }
}

</script>
<template lang="pug">
div
    div(ref="mutations-block" class="mutation")
</template>
<style lang="scss">
    .highlight-region {
        fill: #d8ecff;
    }

    .mutation-click-line {
        stroke: #888;
        stroke-width: 1.5px;
        stroke-dasharray: 3,3;
        pointer-events: none;
    }

    .mutations-tooltip {
        z-index: 1;
        position: absolute;
        text-align: left;
        color: black;
        width: auto;
        height: auto;
        padding: 2px;
        font-size: 12px;
        background-color: rgb(242, 197, 169);
        border: 1px solid black;
        border-radius: 3px;
        pointer-events: none;
        // padding: 10px;
        // border-radius: 5px;
        box-shadow: 2px 2px 5px rgba(0,0,0,0.3);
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
        p { margin: 2px 0; }
        .mutation-table {
            border-collapse: collapse;
            margin-top: 6px;
            font-size: 11px;
            th, td {
                border: 1px solid rgba(0,0,0,0.2);
                padding: 2px 5px;
                text-align: left;
                white-space: nowrap;
            }
            th {
                background-color: rgba(0,0,0,0.08);
                font-weight: bold;
            }
        }
    }
    

</style>