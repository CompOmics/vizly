<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue'
import { useSharedZoomService } from '@/composables/SharedZoomService.js'
import { setHighlightedPeptideService } from '@/composables/HighlightedPeptide.js'

/**
 * One translucent band over a stack of tracks (SequenceAxis, CoveragePlot, DotPlot, LinesChart, ...)
 * marking the selected peptide / mutation. Place it inside a `position: relative` wrapper around the
 * tracks; it covers the wrapper's full height and follows the shared zoom.
 */
const props = defineProps({
    sequenceLength: { type: Number, required: true },
    // plot-area margins of the tracks (all vizly tracks use 44 / 40)
    marginLeft:  { type: Number, default: 44 },
    marginRight: { type: Number, default: 40 },
})

const { sharedZoom } = useSharedZoomService()
const { chosenPeptide } = setHighlightedPeptideService()

const root = useTemplateRef<HTMLDivElement>('root')
const width = ref(0)
let observer: ResizeObserver | null = null

onMounted(() => {
    if (!root.value) return
    width.value = root.value.offsetWidth
    observer = new ResizeObserver(([entry]) => { width.value = entry.contentRect.width })
    observer.observe(root.value)
})
onBeforeUnmount(() => observer?.disconnect())

const band = computed(() => {
    const start = Number(chosenPeptide[0])
    const end = Number(chosenPeptide[1])
    if (!(start > 0) || !(end > 0)) return null
    const plotWidth = width.value - props.marginLeft - props.marginRight
    // visible domain: the shared zoom once someone zoomed, otherwise the whole sequence
    const zoomed = sharedZoom[0] !== sharedZoom[1]
    const d0 = zoomed ? sharedZoom[0] : 0.5
    const d1 = zoomed ? sharedZoom[1] : props.sequenceLength + 0.5
    const k = plotWidth / (d1 - d0)
    const first = Math.min(start, end)
    const last = Math.max(start, end)
    // a single residue is ~1px wide when zoomed out: keep it visible, centred on the residue
    const MIN_WIDTH = 8
    const trueWidth = (last - first + 1) * k
    const bandWidth = Math.max(MIN_WIDTH, trueWidth)
    return {
        left: `${(first - 0.5 - d0) * k - (bandWidth - trueWidth) / 2}px`,
        width: `${bandWidth}px`,
    }
})
</script>
<template lang="pug">
div(ref="root" class="track-highlight")
    div(class="track-highlight__plot" :style="{ left: marginLeft + 'px', right: marginRight + 'px' }")
        div(v-if="band" class="track-highlight__band" :style="band")
</template>
<style lang="scss" scoped>
.track-highlight {
    position: absolute;
    inset: 0;
    pointer-events: none;
    z-index: 1; // above the charts, below the tooltips
}
.track-highlight__plot {
    position: absolute;
    top: 0;
    bottom: 0;
    overflow: hidden;
}
.track-highlight__band {
    position: absolute;
    top: 0;
    bottom: 0;
    // multiply keeps the dots, lines and letters under the band at full strength
    mix-blend-mode: multiply;
    background: rgba(66, 133, 244, 0.18);
    border-left: 1px solid rgba(66, 133, 244, 0.4);
    border-right: 1px solid rgba(66, 133, 244, 0.4);
    box-sizing: border-box;
}
</style>
