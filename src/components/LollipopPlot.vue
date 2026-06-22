<script setup lang="ts">
import { watch, onMounted, useTemplateRef, type PropType } from 'vue'
import * as d3 from 'd3'
import { setHighlightedPeptideService } from '@/composables/HighlightedPeptide.js'
import { useSharedZoomService } from '@/composables/SharedZoomService.js'

interface DataPoint {
    position: number
    [key: string]: any
}

const props = defineProps({
    sequence:       { type: String as PropType<string | null>,                                   default: null },
    sequenceLength: { type: Number as PropType<number | null>,                                   default: null },
    points:         { type: Array as PropType<DataPoint[]>,                                      default: () => [] },
    xAxisLabel:     { type: String,                                                              default: 'Position' },
    pointColor:     { type: [String, Function] as PropType<string | ((d: DataPoint) => string)>, default: '#374151' },
    pointValue:     { type: Function as PropType<(d: DataPoint) => number>,                      default: null },
    tooltipContent: { type: Function as PropType<(d: DataPoint) => string>,                      default: null },
    showCompass:    { type: Boolean,                                                             default: true },
})

const emits = defineEmits<{
    click: [d: DataPoint]
    zoomed: [event: any]
}>()

const { setPeptide, clearPeptide } = setHighlightedPeptideService()
const { finalDomain, finalDomainSetter, lastUpdater, updateZone } = useSharedZoomService()
const container = useTemplateRef<HTMLDivElement>('seq-container')

const instanceId = Math.random().toString(36).slice(2, 8)
const margin = { top: 0, right: 40, bottom: 80, left: 40 }
const ptmRadius = 8
const lollipopY = 100
const svg_height = 300
let svg_width = 0, chart_width = 0, chart_height = 0

let xScale: d3.ScaleLinear<number, number>
let xAxis: d3.Axis<d3.NumberValue>
let zoom: any
let svgRoot: any, svgInner: any
let ptmLines: any, ptmSites: any, seqText: any

const getSeqLen = (): number =>
    props.sequence ? props.sequence.length : (props.sequenceLength ?? 100)

const getColor = (d: DataPoint): string =>
    typeof props.pointColor === 'function' ? props.pointColor(d) : (props.pointColor as string)

const getFill = (d: DataPoint): number =>
    props.pointValue ? Math.max(0, Math.min(1, props.pointValue(d))) : 1

const defaultTooltipHtml = (d: DataPoint): string => {
    const residue = props.sequence ? props.sequence[d.position - 1] ?? '' : ''
    const rows = Object.entries(d)
        .filter(([k]) => k !== 'position')
        .map(([k, v]) => `<tr><td style="padding:1px 5px">${k.replace(/_/g, ' ')}</td><td style="padding:1px 5px">${v ?? '—'}</td></tr>`)
        .join('')
    return `<p><strong>Position ${d.position}${residue ? ` (${residue})` : ''}</strong></p>`
        + (rows ? `<table style="border-collapse:collapse;font-size:11px;margin-top:4px"><tbody>${rows}</tbody></table>` : '')
}

const clearPlot = () => {
    if (container.value) d3.select(container.value).selectAll('svg').remove()
    d3.selectAll(`.seq-axis-tooltip-${instanceId}`).remove()
    svgRoot = null; svgInner = null; ptmLines = null; ptmSites = null; seqText = null
}

const setPlotParams = () => {
    if (!container.value) return
    svg_width = container.value.offsetWidth
    chart_width = svg_width - margin.left - margin.right
    chart_height = svg_height - margin.top - margin.bottom
}

const renderPlot = () => {
    if (!container.value) return
    clearPlot()
    setPlotParams()

    const len = getSeqLen()
    xScale = d3.scaleLinear().domain([1, len]).range([0, chart_width]).nice()
    xAxis = d3.axisBottom(xScale)

    const tooltip = d3.select('body')
        .append('div')
        .attr('class', `seq-axis-tooltip-${instanceId}`)
        .style('position', 'absolute')
        .style('visibility', 'hidden')
        .style('pointer-events', 'none')
        .style('background', 'lightsteelblue')
        .style('border', '1px solid #333')
        .style('border-radius', '3px')
        .style('padding', '4px 6px')
        .style('font-size', '12px')

    zoom = d3.zoom()
        .scaleExtent([1, (4 / 120) * len])
        .translateExtent([[0, 0], [chart_width, chart_height]])
        .on('zoom', zoomed)
        .on('end', (event: any) => {
            if (event.sourceEvent !== null) finalDomainSetter()
        })

    const svgEl = d3.select(container.value)
        .append('svg')
        .attr('width', svg_width)
        .attr('height', svg_height)
        .style('background-color', 'white')

    svgRoot = svgEl.append('g').attr('transform', `translate(${margin.left},${margin.top})`)

    svgInner = svgRoot.append('svg')
        .attr('width', chart_width)
        .attr('height', chart_height)
        .append('g')
        .call(zoom)

    svgInner.append('rect')
        .attr('width', chart_width).attr('height', chart_height)
        .style('fill', 'white')
        .on('click', () => clearPeptide())

    svgRoot.append('g').classed('xAxis', true)
        .attr('transform', `translate(0,${chart_height})`)
        .call(xAxis)

    svgRoot.append('text')
        .attr('text-anchor', 'middle')
        .attr('x', chart_width / 2)
        .attr('y', chart_height + 30)
        .text(props.xAxisLabel)
        .style('font-size', '13px')
        .style('font-family', 'Arial')

    const points = props.points as DataPoint[]

    ptmLines = svgInner.append('g').attr('class', 'lollipop-stems')
        .selectAll('line')
        .data(points)
        .enter()
        .append('line')
        .attr('stroke-width', 1)
        .attr('stroke', '#666')
        .attr('x1', (d: DataPoint) => xScale(d.position))
        .attr('y1', chart_height - 5)
        .attr('x2', (d: DataPoint) => xScale(d.position))
        .attr('y2', lollipopY)

    const fillDefs = svgInner.append('defs')
    fillDefs.selectAll('clipPath')
        .data(points)
        .enter()
        .append('clipPath')
        .attr('id', (_: DataPoint, i: number) => `${instanceId}-fill-clip-${i}`)
        .append('rect')
        .attr('x', -ptmRadius)
        .attr('width', ptmRadius * 2)
        .attr('y', (d: DataPoint) => ptmRadius - ptmRadius * 2 * getFill(d))
        .attr('height', (d: DataPoint) => ptmRadius * 2 * getFill(d))

    ptmSites = svgInner.append('g').attr('class', 'lollipop-nodes')
        .selectAll('g.lollipop-node')
        .data(points)
        .enter()
        .append('g')
        .attr('class', 'lollipop-node')
        .attr('transform', (d: DataPoint) => `translate(${xScale(d.position)},${lollipopY})`)
        .style('cursor', 'pointer')
        .on('mouseover', (event: MouseEvent, d: DataPoint) => {
            d3.select(event.currentTarget as Element).select('.lollipop-outline').style('stroke-width', 3)
            const html = props.tooltipContent ? props.tooltipContent(d) : defaultTooltipHtml(d)
            tooltip.style('visibility', 'visible').style('opacity', 0.9)
                .style('left', `${event.pageX}px`)
                .style('top', `${event.pageY - 28}px`)
                .html(html)
        })
        .on('mouseout', (event: MouseEvent) => {
            d3.select(event.currentTarget as Element).select('.lollipop-outline').style('stroke-width', 2)
            tooltip.style('visibility', 'hidden').style('opacity', 0)
        })
        .on('click', (event: MouseEvent, d: DataPoint) => {
            event.stopPropagation()
            setPeptide({ start: d.position, end: d.position })
            emits('click', d)
        })

    ptmSites.append('circle').attr('class', 'lollipop-base').attr('r', ptmRadius).style('fill', 'white')
    ptmSites.append('circle').attr('class', 'lollipop-fill').attr('r', ptmRadius)
        .style('fill', (d: DataPoint) => getColor(d))
        .attr('clip-path', (_: DataPoint, i: number) => `url(#${instanceId}-fill-clip-${i})`)
    ptmSites.append('circle').attr('class', 'lollipop-outline').attr('r', ptmRadius)
        .style('fill', 'none')
        .style('stroke', (d: DataPoint) => getColor(d))
        .style('stroke-width', 2)

    const seqArr = props.sequence ? props.sequence.split('') : []
    seqText = svgInner.append('g').attr('class', 'sequence-letters')
        .selectAll('text')
        .data(seqArr)
        .enter()
        .append('text')
        .attr('y', chart_height - 2)
        .text((d: string) => d)
        .attr('x', (_: string, i: number) => xScale(i + 1))
        .style('font-size', '13px')
        .attr('text-anchor', 'middle')
        .attr('visibility', 'hidden')

    if (props.showCompass) createCompass()
}

const zoomed = (event: any) => {
    const newX = event.transform.rescaleX(xScale)
    svgRoot?.select('.xAxis').call((xAxis as any).scale(newX))
    ptmSites?.attr('transform', (d: DataPoint) => `translate(${newX(d.position)},${lollipopY})`)
    ptmLines
        ?.attr('x1', (d: DataPoint) => newX(d.position))
        .attr('x2', (d: DataPoint) => newX(d.position))
    seqText
        ?.attr('x', (_: string, i: number) => newX(i + 1))
        .attr('visibility', newX.domain()[1] - newX.domain()[0] < 60 ? 'visible' : 'hidden')
    if (event.sourceEvent !== null) {
        updateZone(newX.domain(), container)
        emits('zoomed', event)
    }
}

const applyReset = () => svgInner?.transition().duration(2000).call(zoom.transform, d3.zoomIdentity)
const zoomIn   = () => svgInner?.transition().duration(200).call(zoom.scaleBy, 1.5)
const zoomOut  = () => svgInner?.transition().duration(200).call(zoom.scaleBy, 0.66)
const panLeft  = () => svgInner?.transition().duration(500).call(zoom.translateBy,  10 * 1200 / getSeqLen(), 0)
const panRight = () => svgInner?.transition().duration(500).call(zoom.translateBy, -10 * 1200 / getSeqLen(), 0)

const createCompass = () => {
    const btn = (sel: any, onClick: () => void) =>
        sel.style('fill', 'white').style('stroke', '#666').style('stroke-width', '1')
            .on('mouseover', function(this: Element) { d3.select(this).style('fill', '#bdbdbd') })
            .on('mouseout',  function(this: Element) { d3.select(this).style('fill', 'white') })
            .on('click', onClick)

    btn(svgRoot.append('circle').attr('cx', chart_width - 64).attr('cy', 15).attr('r', 10), applyReset)
    svgRoot.append('circle').attr('cx', chart_width - 64).attr('cy', 15).attr('r', 3)
        .style('fill', 'none').style('stroke', '#666').style('stroke-width', 2)

    btn(svgRoot.append('circle').attr('cx', chart_width - 42).attr('cy', 15).attr('r', 10), zoomIn)
    svgRoot.append('line').attr('stroke-width', 2).attr('stroke', '#666')
        .attr('x1', chart_width - 46).attr('y1', 15).attr('x2', chart_width - 38).attr('y2', 15)
    svgRoot.append('line').attr('stroke-width', 2).attr('stroke', '#666')
        .attr('x1', chart_width - 42).attr('y1', 11).attr('x2', chart_width - 42).attr('y2', 19)

    btn(svgRoot.append('circle').attr('cx', chart_width - 86).attr('cy', 15).attr('r', 10), zoomOut)
    svgRoot.append('line').attr('stroke-width', 2).attr('stroke', '#666')
        .attr('x1', chart_width - 90).attr('y1', 15).attr('x2', chart_width - 82).attr('y2', 15)

    btn(svgRoot.append('path').attr('d', `M${chart_width - 118} 14 l20 -12 a100,40 0 0,0 0,24z`), panLeft)
    btn(svgRoot.append('path').attr('d', `M${chart_width - 10} 14 l-20 -12 a100,40 0 0,1 0,24z`), panRight)
}

watch(finalDomain, () => {
    if (lastUpdater.value !== container && svgInner && zoom && xScale && finalDomain[0] !== finalDomain[1]) {
        svgInner.transition().duration(100).call(zoom.transform, d3.zoomIdentity
            .scale(chart_width / (xScale(finalDomain[1]) - xScale(finalDomain[0])))
            .translate(-xScale(finalDomain[0]), 0))
    }
})

watch(() => [props.sequence, props.sequenceLength, props.points], () => { renderPlot() }, { deep: true })

onMounted(() => { renderPlot() })
</script>

<template lang="pug">
div(ref="seq-container" class="sequence-axis")
</template>

<style lang="scss" scoped>
.sequence-axis {
    width: 100%;
    height: 300px;
}
</style>
