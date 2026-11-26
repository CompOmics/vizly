<script setup lang="ts">
import { ref, watch, onMounted, useTemplateRef, type PropType } from 'vue'
import * as d3 from 'd3'
import { useSharedZoomService } from '@/composables/SharedZoomService.js'
import { setHighlightedPeptideService } from '@/composables/HighlightedPeptide.js'

const { finalDomain, finalDomainSetter, lastUpdater, updateZone } = useSharedZoomService()
const { chosenPeptide, setPeptide } = setHighlightedPeptideService()

const lineChart = useTemplateRef('line-chart')
const data = ref(null)
let svg = ''
let sequence = []
let xScale = ''
let currentXScale = null
let yScale = ''
let xAxis =''
let yAxis = ''
let xAxisGroup = null
let line = ''
let zoom = ''
let svg2 =''
let proteinseq = ''
let path = ''
let highlightRect = null
// let proteinseq =''
const margin = { top: 10, right: 40, bottom: 30, left: 44 }
let svg_width=0, svg_height=0, chart_width=0, chart_height=0, moveXaxis=0

interface BioPropertyEntry {
    position: number
    residue: string
    secondary_structure?: string
    backbone_dynamics?: number
    disordered_propensity?: number
    early_folding?: number
    [key: string]: any
}

const props = defineProps({
    bioProperties: {
        type: Array as PropType<BioPropertyEntry[]>,
        default: () => []
    },
    showXAxis: {
        type: Boolean,
        default: false
    },
    // draw the selected-peptide band inside this chart; turn off when a TrackHighlight overlay is used
    highlight: {
        type: Boolean,
        default: true
    }
})
const emits = defineEmits(['zoomed'])

watch(
    () => props.bioProperties,
    () => {
        setPlotParams()
        setSequence()
        data.value = setDataSeries()
        initLinesChart()
    },
    { deep: true }
)
watch(
    finalDomain,
    () => {
        if (lastUpdater.value !== lineChart) {
            if (svg) {
                svg.transition().duration(100).call(zoom.transform, d3.zoomIdentity
                    .scale(chart_width / (xScale(finalDomain[1]) - xScale(finalDomain[0])))
                    .translate(-xScale(finalDomain[0]), 0))
            }
        }
    }
)

watch(
    () => [chosenPeptide[0], chosenPeptide[1]],
    () => {
        updateHighlightRegion(currentXScale || xScale)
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

const selectPosition = (position) => {
    const roundedPosition = Math.round(position)
    if (!Number.isFinite(roundedPosition) || roundedPosition <= 0) return

    setPeptide({ start: roundedPosition, end: roundedPosition })
}

const setSequence = () => {
    sequence.length = 0
    props.bioProperties.forEach(el => {
        sequence.push(el.residue)
    })
}
const setDataSeries = () => {
    let refactoredData = {
        series: [
            { type: 'backbone_dynamics', values: [] as number[] },
            { type: 'disordered_propensity', values: [] as number[] },
            { type: 'early_folding', values: [] as number[] }
        ],
        positions: sequence.map((_, i) => i + 1)
    }

    props.bioProperties.forEach(el => {
        for(const [key, value] of Object.entries(el)) {
            if(key === 'backbone_dynamics'){
                refactoredData.series[0].values.push(value)
            } else if (key === 'disordered_propensity'){
                refactoredData.series[1].values.push(value)
            } else if (key === 'early_folding'){
                refactoredData.series[2].values.push(value)
            }
        }
    })
    console.log('refactoredData Series',refactoredData)
    return refactoredData

}
const setData = () => {
    let refactoredData = []
    props.bioProperties.forEach(el => {
        const commonElements = {
            'position': el.position,
            'residue': el.residue,
            'secondary_structure': el.secondary_structure
        }
        const varriedElements = ['backbone_dynamics', 'disordered_propensity','early_folding']
        for(const [key, value] of Object.entries(el)) {
            // console.log('key', key)
            let temp = {}
            if(varriedElements.includes(key)){
                temp['value'] = value
                temp['type'] = key
                Object.assign(temp, commonElements)
                refactoredData.push(temp)
            }
        }
    })
    return refactoredData
}
const setPlotParams = () => {
    svg_width = lineChart.value.offsetWidth,
    svg_height = 150,
    chart_width = svg_width - margin.left - margin.right,
    chart_height = svg_height - margin.top - margin.bottom,
    moveXaxis = 0;
}

const initLinesChart = () => {
    console.log('initLinesChart')
    xAxisGroup = null
    let xMax = sequence.length,
        xMin = 1;

    xScale = d3.scaleLinear()
        .range([0, chart_width])
        .domain([xMin - 0.5, xMax + 0.5]);
    currentXScale = xScale
    const xcopy = xScale.copy()
    yScale = d3.scaleLinear()
        .domain([0, 1]).nice()
        .range([chart_height, 0]);
    const ycopy = yScale.copy()
    zoom = d3.zoom()
        .scaleExtent([1, Math.max(1, 4/120 * sequence.length)])
        .translateExtent([[0,0], [chart_width, chart_height]])
        .extent([[0,0], [chart_width, chart_height]])
        .on('zoom', zoomed)
        .on('end', (event) => {
            console.log('line zoom end', event)
            const { sourceEvent } = event
            if(sourceEvent !== null) {
                finalDomainSetter()
            }
        })
    d3.select("#line-chart").selectAll("*").remove()
    const svgEl = d3.select("#line-chart")
        .append("svg")
        .attr("width", svg_width)
        .attr("height", svg_height)
        .style("background-color", "white")
        .style("overflow", "visible")

    const defs = svgEl.append('defs')
    defs.append('clipPath')
        .attr('id', 'line-chart-clip')
        .append('rect')
        .attr('width', chart_width)
        .attr('height', chart_height)
    defs.append('clipPath')
        .attr('id', 'line-chart-h-clip')
        .append('rect')
        .attr('x', 0).attr('y', -9999).attr('width', chart_width).attr('height', 19998)

    svg = svgEl.append("g")
        .attr("transform", "translate(" + margin.left + "," + margin.top + ")")

    // init y axis
    yAxis = svg.append('g')
        .call(d3.axisLeft(yScale))
        .call(g => g.select(".domain").remove())
    highlightRect = svg.append('rect')
        .attr('class', 'highlight-region')
        .attr('x', 0)
        .attr('y', -100)
        .attr('width', 0)
        .attr('height', svg_height + 200)
        .attr('clip-path', 'url(#line-chart-h-clip)')
        .style('fill', '#d8ecff')
        .style('opacity', 0)
        .style('pointer-events', 'none')
    const listenerRect = svg.append('rect')
        .attr('class','listener-rect-biophysical')
        .attr('x', 0)
        .attr('y', 0)
        .attr('width', chart_width)
        .attr('height', chart_height)
        .style('opacity', 0)
        .call(zoom)
        .on('click', (event) => {
            const clickedPosition = xcopy.invert(d3.pointer(event)[0])
            selectPosition(clickedPosition)
        })
        .on("mouseover", mouseover)
        .on("mousemove", mousemove)
        .on("mouseout", mouseout)

    // Compute the points in pixel space as [x, y, z], where z is the name of the series.
    const points = data.value.series.map((d) => {
        console.log('points d', d)
        //[xScale(d.position), yScale(d.value), d.type]
    });
    //const groups = d3.rollup(points, v => Object.assign(v, {z: v[0][2]}), d => d[2])
    line = (linedata, x, y) => {
        // console.log(linedata)
        return d3.line()
            .x((d, i) => x(i+1))
            .y(d => y(d))
            (linedata)
    }
    const colors = ['#64e04c', '#ff0000', '#14cccc']
    path = svg
        .append('g')
        .attr('fill', 'none')
        .attr('clip-path', 'url(#line-chart-clip)')
        .selectAll('path')
        .data(data.value.series)
        .join('path')
        .attr('d', d => line(d.values, xScale, yScale))
        .attr('stroke', (d,i) => colors[i])
        .attr('stroke-width', 2)
        .attr('stroke-linejoin', 'round')
        .attr('stroke-linecap', 'round')
        .style('mix-blend-mode', 'multiply')
    const tooltip = d3
        .select('body')
        .append('div')
        .attr('class', 'tooltip_peptide')
        .style('visibility', 'hidden')
    const verticalLine = svg
        .append('g')
        .style('visibility', 'hidden')
    verticalLine.append('line')
        .attr('class', 'hover-line')
    const dot = svg
        .append('g')
        .attr('display', 'none')
    dot.append("circle")
        .attr("r", 2.5)

    // legend
    // const size = 20
    // const keys = ['Backbone dynamics', 'Disordered propensity', 'Early folding']
    // svg.append('g')
    //     .selectAll('myrect')
    //     .data(keys)
    //     .enter()
    //     .append("rect")
    //     .attr('class', 'myrect')
    //     .attr("x", (d, i) => svg_width/3 + i*(size+150) + 10)
    //     // .attr("y", (d,i) => 10 + i*(size+5) ) // 100 is where the first dot appears. 25 is the distance between dots
    //     .attr("y", (d,i) => 180)
    //     .attr("width", size)
    //     .attr("height", size)
    //     .style("fill", (d, i) => colors[i] )

    // // Add one dot in the legend for each name.
    // svg.append('g')
    //     .selectAll('mylabel')
    //     .data(keys)
    //     .enter()
    //     .append("text")
    //     .attr('class', 'mylabel')
    //     .attr("x", (d, i) => svg_width/3 + i*(size+150) + size+10)
    //     // .attr("y", (d,i) => -10 + i*(size+5) + (size/2) ) // 100 is where the first dot appears. 25 is the distance between dots
    //     .attr("y", (d,i) => 190) 
    //     .style("fill", (d, i) => colors[i])
    //     .text(d => d )
    //     .attr("text-anchor", "left")
    //     .style("alignment-baseline", "middle")
    function mousemove(event) {
        const currentXScale = d3.zoomTransform(event.currentTarget).rescaleX(xScale)
        const [rawX, rawY] = d3.pointer(event)
        const xm = currentXScale.invert(rawX)
        const ym = ycopy.invert(rawY)

        const i = d3.bisectCenter(data.value.positions, xm)
        const el = props.bioProperties.find(d => d.position === data.value.positions[i])
        const s = d3.least(data.value.series, d => Math.abs(d.values[i] - ym))

        const xPx = currentXScale(data.value.positions[i])
        const yPx = yScale(s.values[i])
        dot.attr("transform", `translate(${xPx},${yPx})`)
        verticalLine
            .select('line')
            .attr('x1', xPx)
            .attr('x2', xPx)
            .attr('y1', -25)
            .attr('y2', chart_height)
            .style('visibility', 'visible')
        tooltip.transition()
                .duration(200)
                .style('visibility', 'visible')
                .style('opacity', 0.9)
        tooltip
            .style('left', event.pageX + 5 + 'px')
            .style('top', event.pageY - 28 + 'px')
            .html('<p> Position: '+el.position+'</p>' +
                '<p> Backbone dynamics: '+el.backbone_dynamics+'</p>' +
                '<p> Disordered propensity: '+el.disordered_propensity+'</p>' +
                '<p> Early folding: '+el.early_folding+'</p>' +
                '<p> Secondary structure: '+el.secondary_structure+'</p>' +
                '<p> Residue: '+el.residue+'</p>'
            )
        
        svg.property("value", data.value[i]).dispatch("input", {bubbles: true});
    }

    function mouseover (){
        path.style("mix-blend-mode", null)
            // .style("stroke", "#dddddd");
        dot.attr("display", null);
        verticalLine.style('visibility', 'hidden')
    }

    function mouseout () {
        path.style("mix-blend-mode", "multiply").style("stroke", null);
        dot.attr("display", "none");
        svg.node().value = null;
        svg.dispatch("input", {bubbles: true});
        tooltip.transition()
            .duration(500)
            .style('visibility', 'hidden')
            .style('opacity', 0)
        verticalLine
            .select('line')
            .style('visibility', 'hidden')
    }

    if (props.showXAxis) {
        xAxisGroup = svg.append('g')
            .attr('class', 'x-axis')
            .attr('transform', `translate(0, ${chart_height})`)
            .style('pointer-events', 'none')
            .call(d3.axisBottom(xScale))
    }
    updateHighlightRegion(xScale)
}
const zoomed = (event) => {
    console.log('zoomed line chart')
    const { transform, sourceEvent } = event
    // create new scale ojects based on event
    const new_xScale = transform.rescaleX(xScale)
    currentXScale = new_xScale
    // update axes
    path.attr('d', d => line(d.values, new_xScale, yScale))
    if (xAxisGroup) {
        xAxisGroup.call(d3.axisBottom(new_xScale))
    }
    updateHighlightRegion(new_xScale)
        //     .x(d => new_xScale(d[0]))
        //     .y(d => d[1])
        // )
    // proteinseq.attr('x', (d, i) => new_xScale(i+1))
    // if (new_xScale.domain()[1] - new_xScale.domain()[0] >= 60) {
    //     proteinseq.attr("visibility", "hidden")
    // } else {
    //     proteinseq.attr("visibility", "visible")
    // }
    if(sourceEvent !== null){
        updateZone(new_xScale.domain(), lineChart)
        // finalDomainSetter()
        emits('zoomed', event)
    }
}

onMounted(() => {
    setPlotParams()
    setSequence()
    data.value = setDataSeries()
    initLinesChart()
})
</script>
<template lang="pug">
div(ref="line-chart" id="line-chart")
</template>

<style lang="scss">
.highlight-region {
    fill: #d8ecff;
}

.hover-line{
    stroke: #bab6b6;
    stroke-width: 2px;
    stroke-dasharray: 3,3;
}
</style>