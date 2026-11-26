<script setup lang="ts">
import { onMounted, onBeforeUnmount, useTemplateRef, watch, type PropType } from 'vue'
import { useSharedZoomService } from '@/composables/SharedZoomService.js'
import { setHighlightedPeptideService } from '@/composables/HighlightedPeptide.js'
import { CoveragePlotCore, type CoveragePlotOptions, type CoveragePlotPeptide } from '@/core/CoveragePlotCore'

const { finalDomain, finalDomainSetter, lastUpdater, updateZone } = useSharedZoomService()
const { setPeptide, clearPeptide } = setHighlightedPeptideService()

const peptideCoverage = useTemplateRef('peptide-coverage')

const props = defineProps({
    items: {
        type: Array as PropType<any[]>,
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
        type: Function as PropType<(d: Record<string, any>) => string>,
        default: null
    },
    colorByField: {
        type: String,
        default: null
    },
    colorByFieldColors: {
        type: Object as PropType<Record<string, string> | null>,
        default: null
    },
    defaultPeptideColor: {
        type: String,
        default: '#5e99c5'
    },
    modificationMarker: {
        type: String as PropType<'line' | 'circle' | 'star'>,
        default: 'circle'
    },
    modificationColor: {
        type: String,
        default: '#f43c09'
    },
    modificationColors: {
        type: Object as PropType<Record<string, string> | null>,
        default: null
    },
    modificationColorKey: {
        type: String,
        default: 'unimod_name'
    },
    showRowLabels: {
        type: Boolean,
        default: false
    },
    rowLabelField: {
        type: String,
        default: 'peptide_sequence'
    },
    peptideCap: {
        type: String as PropType<'round' | 'square'>,
        default: 'square'
    }
})

const emits = defineEmits(['zoomed', 'peptideClick', 'tooltipClose'])

let core: CoveragePlotCore | null = null

// Bridges the framework-agnostic core's callbacks into this app's cross-component
// zoom-sync and peptide-highlight composables — the core itself knows nothing about Vue.
const buildOptions = (): Partial<CoveragePlotOptions> => ({
    items: props.items as CoveragePlotPeptide[],
    sequence: props.sequence,
    showXAxis: props.showXAxis,
    tooltipContent: props.tooltipContent,
    colorByField: props.colorByField,
    colorByFieldColors: props.colorByFieldColors,
    defaultPeptideColor: props.defaultPeptideColor,
    modificationMarker: props.modificationMarker,
    modificationColor: props.modificationColor,
    modificationColors: props.modificationColors,
    modificationColorKey: props.modificationColorKey,
    showRowLabels: props.showRowLabels,
    rowLabelField: props.rowLabelField,
    peptideCap: props.peptideCap,
    onPeptideClick: (peptide: CoveragePlotPeptide) => {
        setPeptide(peptide)
        emits('peptideClick', peptide)
    },
    // closing the tooltip also removes the selected-peptide highlight
    onTooltipClose: () => {
        clearPeptide()
        emits('tooltipClose')
    },
    onZoom: (domain, event) => {
        updateZone(domain, peptideCoverage)
        emits('zoomed', event)
    },
    onZoomEnd: () => finalDomainSetter(),
})

watch(
    () => [props.items, props.sequence, props.peptideCap],
    () => {
        core?.update(buildOptions())
    },
    { deep: true }
)

watch(
    finalDomain,
    () => {
        if (lastUpdater.value !== peptideCoverage) {
            core?.setZoomDomain(finalDomain as unknown as [number, number])
        }
    }
)

onMounted(() => {
    if (peptideCoverage.value) {
        core = new CoveragePlotCore(peptideCoverage.value, buildOptions())
    }
})

onBeforeUnmount(() => {
    core?.destroy()
    core = null
})
</script>
<template lang="pug">
    div
        div(id="peptide-coverage" ref="peptide-coverage" class="protein_block" style="z-index: 0; position: relative;")
</template>
<style lang="scss">
.bar{
    background-color: #5E99C5;
}
.peptide-coverage-tooltip{
    z-index: 1;
    position: absolute;
    text-align: left;
    color: black;
    width: auto;
    height: auto;
    padding: 2px;
    font-size: 12px;
    background-color: rgb(191, 202, 241);
    border: 1px solid black;
    border-radius: 3px;
    pointer-events: none;
    box-shadow: 2px 2px 5px rgba(0,0,0,0.3);
    .close-btn{
        position: absolute;
        top: 5px;
        right: 10px;
        cursor: pointer;
        font-weight: bold;
        font-size: 16px;
        line-height: 1;
        padding: 0 4px;
        margin-bottom: 10px;
    }
    p:nth-of-type(1){
        margin-top: 20px;
    }
}
</style>
