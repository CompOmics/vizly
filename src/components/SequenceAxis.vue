<script setup lang="ts">
import { watch, onMounted, useTemplateRef, type PropType } from 'vue'
import * as d3 from 'd3'
import { setHighlightedPeptideService } from '@/composables/HighlightedPeptide.js'
import { useSharedZoomService } from '@/composables/SharedZoomService.js'

const props = defineProps({
    sequence:       { type: String as PropType<string | null>, default: null },
    sequenceLength: { type: Number as PropType<number | null>, default: null },
    xAxisLabel:     { type: String, default: 'Position' },
    showCompass:    { type: Boolean, default: true },
})

const emits = defineEmits<{
    zoomed: [event: any]
}>()

const { clearPeptide } = setHighlightedPeptideService()
const { finalDomain, finalDomainSetter, lastUpdater, updateZone } = useSharedZoomService()
const container = useTemplateRef<HTMLDivElement>('seq-container')

const svg_height = 90
const margin = { top: 30, right: 40, bottom: 30, left: 44 }
let svg_width = 0, chart_width = 0, chart_height = 0

let xScale: d3.ScaleLinear<number, number>
let xAxis: d3.Axis<d3.NumberValue>
let zoom: any
let svgRoot: any, svgInner: any, seqText: any

const getSeqLen = (): number =>
    props.sequence ? props.sequence.length : (props.sequenceLength ?? 100)

const clearPlot = () => {
    if (container.value) d3.select(container.value).selectAll('svg').remove()
    svgRoot = null; svgInner = null; seqText = null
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
    // residue i occupies [i - 0.5, i + 0.5]: same domain as the other tracks, so they line up
    xScale = d3.scaleLinear().domain([0.5, len + 0.5]).range([0, chart_width])
    xAxis = d3.axisBottom(xScale)

    zoom = d3.zoom()
        .scaleExtent([1, (4 / 120) * len])
        .translateExtent([[0, 0], [chart_width, chart_height]])
        .on('zoom', zoomed)
        .on('end', (event: any) => {
            if (event.sourceEvent !== null || userDriven) finalDomainSetter()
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
        .attr('width', chart_width)
        .attr('height', chart_height)
        .style('fill', 'white')
        .on('click', () => clearPeptide())

    svgRoot.append('g').classed('xAxis', true)
        .attr('transform', `translate(0,${chart_height})`)
        .call(xAxis)

    svgRoot.append('text')
        .attr('text-anchor', 'middle')
        .attr('x', chart_width / 2)
        .attr('y', chart_height + 25)
        .text(props.xAxisLabel)
        .style('font-size', '13px')
        .style('font-family', 'Arial')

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
    seqText
        ?.attr('x', (_: string, i: number) => newX(i + 1))
        .attr('visibility', newX.domain()[1] - newX.domain()[0] < 60 ? 'visible' : 'hidden')
    if (event.sourceEvent !== null || userDriven) {
        updateZone(newX.domain(), container)
        emits('zoomed', event)
    }
}

// Compass buttons zoom programmatically (no sourceEvent), which the other tracks would treat as
// a sync echo. While one of these transitions runs, report it as a user zoom so they follow.
let userDriven = false
const drive = (transition: any) => {
    userDriven = true
    transition?.on('end.drive interrupt.drive', () => { userDriven = false })
}
const applyReset = () => drive(svgInner?.transition().duration(2000).call(zoom.transform, d3.zoomIdentity))
const zoomIn   = () => drive(svgInner?.transition().duration(200).call(zoom.scaleBy, 1.5))
const zoomOut  = () => drive(svgInner?.transition().duration(200).call(zoom.scaleBy, 0.66))
const panLeft  = () => drive(svgInner?.transition().duration(500).call(zoom.translateBy,  10 * 1200 / getSeqLen(), 0))
const panRight = () => drive(svgInner?.transition().duration(500).call(zoom.translateBy, -10 * 1200 / getSeqLen(), 0))

const createCompass = () => {
    const btn = (sel: any, onClick: () => void) =>
        sel.style('fill', 'white').style('stroke', '#666').style('stroke-width', '1')
            .on('mouseover', function(this: Element) { d3.select(this).style('fill', '#bdbdbd') })
            .on('mouseout',  function(this: Element) { d3.select(this).style('fill', 'white') })
            .on('click', onClick)

    btn(svgRoot.append('circle').attr('cx', chart_width - 64).attr('cy', -15).attr('r', 10), applyReset)
    svgRoot.append('circle').attr('cx', chart_width - 64).attr('cy', -15).attr('r', 3)
        .style('fill', 'none').style('stroke', '#666').style('stroke-width', 2)

    btn(svgRoot.append('circle').attr('cx', chart_width - 42).attr('cy', -15).attr('r', 10), zoomIn)
    svgRoot.append('line').attr('stroke-width', 2).attr('stroke', '#666')
        .attr('x1', chart_width - 46).attr('y1', -15).attr('x2', chart_width - 38).attr('y2', -15)
    svgRoot.append('line').attr('stroke-width', 2).attr('stroke', '#666')
        .attr('x1', chart_width - 42).attr('y1', -19).attr('x2', chart_width - 42).attr('y2', -11)

    btn(svgRoot.append('circle').attr('cx', chart_width - 86).attr('cy', -15).attr('r', 10), zoomOut)
    svgRoot.append('line').attr('stroke-width', 2).attr('stroke', '#666')
        .attr('x1', chart_width - 90).attr('y1', -15).attr('x2', chart_width - 82).attr('y2', -15)

    btn(svgRoot.append('path').attr('d', `M${chart_width - 118} -16 l20 -12 a100,40 0 0,0 0,24z`), panLeft)
    btn(svgRoot.append('path').attr('d', `M${chart_width - 10} -16 l-20 -12 a100,40 0 0,1 0,24z`), panRight)
}

watch(finalDomain, () => {
    if (lastUpdater.value !== container && svgInner && zoom && xScale && finalDomain[0] !== finalDomain[1]) {
        svgInner.transition().duration(100).call(zoom.transform, d3.zoomIdentity
            .scale(chart_width / (xScale(finalDomain[1]) - xScale(finalDomain[0])))
            .translate(-xScale(finalDomain[0]), 0))
    }
})

watch(() => [props.sequence, props.sequenceLength], () => { renderPlot() }, { deep: true })

onMounted(() => { renderPlot() })
</script>

<template lang="pug">
div(ref="seq-container" class="sequence-axis")
</template>

<style lang="scss" scoped>
.sequence-axis {
    width: 100%;
    height: 90px;
}
</style>
