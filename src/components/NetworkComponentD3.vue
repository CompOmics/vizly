<script setup lang="ts">
import { ref, watch, onMounted, onBeforeUnmount, computed, useTemplateRef, type PropType } from "vue";
import * as d3 from "d3";

// Define component props
const props = defineProps({
    width: { type: Number, default: 800 },
    height: { type: Number, default: 600 },
    edgeData: { type: Array, default: () => [] },
    nodeData: { type: Array, default: () => [] },
    sequence: { type: String, default: "" },
    modifications: { type: Array, default: () => [] },
    distanceThreshold: { type: Number, default: 8 },
    background: { type: String, default: "#ffffff" },
    showMetadataPanel: { type: Boolean, default: false },
    nodeSize: { type: Number, default: 8 },
    linkOpacity: { type: Number, default: 0.6 },
    maxSimulationTicks: { type: Number, default: 180 },
    labelNodeLimit: { type: Number, default: 300 },
    // node id (residue number) -> fill colour; replaces the built-in phosphorylation/mutation colouring
    nodeColors: { type: Object as PropType<Record<string, string> | null>, default: null },
    // fill of nodes missing from nodeColors
    defaultNodeColor: { type: String, default: "#64748b" },
    // node id -> extra tooltip text, shown under the position when nodeColors is used
    nodeTooltips: { type: Object as PropType<Record<string, string> | null>, default: null },
})
interface Node {
    id: string
}
interface Edge {
    source: string,
    target: string,
    distance: number,
    edgeweight?: number
}

interface Modification {
    uniprot_position?: number | null
    chain?: string | null
    residue?: string | null
    secondary_structure?: string | null
    asa?: number | null
    rsa?: number | null
    position_label?: string | null
}
// Emits for external event handling
const emit = defineEmits([
    "node-click",
    "node-hover",
    "node-select",
    "node-deselect",
]);


// Template refs
const networkContainer = useTemplateRef("networkContainer");
// Refs
// const svgRef = ref(null);
const selectedNode = ref(null)
const previouslySelectedNode = ref(null)
const hoveredNode = ref(null)
let simulation = null
let resizeObserver = null
let zoomBehavior = null
let svgSelection = null
let resizeRafId: number | null = null

// Computed
const colorScale = computed(() => {
    if (!props.nodeData || props.nodeData.length === 0) {
        return d3
            .scaleOrdinal()
            .domain([0, 1, 2])
            .range(["#ef4444", "#3b82f6", "#6b7280"]);
    } else {
        return d3
            .scaleOrdinal()
            .domain([0, 1, 2])
            .range(["#ef4444", "#3b82f6", "#6b7280"])
    }

    // const scores = props.nodeData
    //     .map((d) => d.CombinedScore)
    //     .filter((score) => score != null);
    // if (scores.length === 0) {
    //     return d3
    //         .scaleOrdinal()
    //         .domain([0, 1, 2])
    //         .range(["#ef4444", "#3b82f6", "#6b7280"]);
    // }

    // const minScore = Math.min(...scores);
    // const maxScore = Math.max(...scores);

    // return d3.scaleSequential(d3.interpolateRdBu).domain([maxScore, minScore]);
});

const currentNode = computed(() => selectedNode.value);

const residueLetterForNode = (nodeId: string): string => {
    if (!props.sequence) return "";

    const residueIndex = Number(nodeId) - 1;
    if (!Number.isFinite(residueIndex) || residueIndex < 0 || residueIndex >= props.sequence.length) {
        return "";
    }

    return props.sequence.charAt(residueIndex).toUpperCase();
};

const modificationStateByPosition = computed(() => {
    const states = new Map<number, "phosphorylation" | "mutation" | "both" | "none">()

    for (const modification of props.modifications as Modification[]) {
        const residuePosition = Number(modification?.uniprot_position)
        if (!Number.isFinite(residuePosition)) continue

        const positionLabel = (modification?.position_label || "").toLowerCase()
        const nextState = positionLabel.includes("phosph")
            ? "phosphorylation"
            : positionLabel.includes("mutat")
                ? "mutation"
                : "none"

        const existingState = states.get(residuePosition)

        if (existingState === "both") continue

        if (nextState === "none") {
            if (existingState === undefined) states.set(residuePosition, "none")
            continue
        }

        if (
            (existingState === "phosphorylation" && nextState === "mutation") ||
            (existingState === "mutation" && nextState === "phosphorylation")
        ) {
            states.set(residuePosition, "both")
            continue
        }

        if (existingState === undefined || existingState === "none") {
            states.set(residuePosition, nextState)
        }
    }

    return states
})

const getNodeFill = (nodeId: string) => {
    if (props.nodeColors) return props.nodeColors[nodeId] ?? props.defaultNodeColor
    const residuePosition = Number(nodeId)
    const state = modificationStateByPosition.value.get(residuePosition)

    if (state === "both") return "#16a34a"
    if (state === "phosphorylation") return "#e85d04"
    if (state === "mutation") return "#7b2cbf"
    return "#64748b"
}

const getNodeTitle = (node: any) => {
    if (!node || !node.id) return ""

    let title = `Position ${node.id}`
    if (node.Resname) {
        title += ` (${node.Resname})`
    }

    return title
}

const selectedNodeTitle = computed(() => {
    const node = currentNode.value
    const baseTitle = getNodeTitle(node)
    if (!baseTitle) return ""

    const aa = residueLetterForNode(String(node?.id || ""))
    return aa ? `${baseTitle} | Residue: ${aa}` : baseTitle
})

let nodeSelection: d3.Selection<any, any, any, any> | null = null

const nodeTooltipText = (d: any): string => {
    const extra = props.nodeTooltips?.[String(d.id)]
    return extra ? `${getNodeTitle(d)}\n${extra}` : getNodeTitle(d)
}

// recolouring only touches the existing circles; redrawing would restart the layout
const applyNodeStyles = () => {
    if (!nodeSelection) return
    nodeSelection.attr("fill", (d: any) => getNodeFill(d.id))
    if (props.nodeColors) nodeSelection.select("title").text((d: any) => nodeTooltipText(d))
}

// Methods
const processNetworkData = () => {
    if (!props.edgeData || props.edgeData.length === 0) {
        return { nodes: [], links: [] };
    }

    const residueSet = new Set();
    const edgeList = [];

    props.edgeData.forEach((edge: Edge) => {
        if (edge.distance <= props.distanceThreshold) {
            residueSet.add(edge.source);
            residueSet.add(edge.target);
            edgeList.push({
                source: edge.source,
                target: edge.target,
                distance: edge.distance,
                edgeweight: edge.edgeweight,
            });
        }
    });

    const nodes = Array.from(residueSet).map((resId) => ({
        id: resId,
    }));

    return { nodes, edgeList };
};

const assignGroup = (resId, totalResidues) => {
    const groupSize = totalResidues / 3;
    if (resId < groupSize) return 0;
    if (resId < groupSize * 2) return 1;
    return 2;
};

const draw = () => {
    const container = d3.select(networkContainer.value);
    if (!container.node()) return;

    container.selectAll(".network-graph").remove();
    const svg = container.append('svg')
        .attr('class', 'network-graph')
        .attr('width', props.width)
        .attr('height', props.height)
        .style('background-color', props.background);
    
    // Create a group for zoom/pan transformations
    const g = svg.append('g').attr('class', 'zoom-group');
    
    // Setup zoom behavior
    zoomBehavior = d3.zoom()
        .scaleExtent([0.1, 10]) // Min and max zoom levels
        .on('zoom', (event) => {
            g.attr('transform', event.transform);
        });
    
    svg.call(zoomBehavior);
    svgSelection = svg;
    
    const { nodes, edgeList } = processNetworkData();
    // console.log("Processed nodes:", nodes);
    // console.log("Processed links:", edgeList);
    // const nodeData = nodes.map((d) => ({ ...d }));
    // const linkData = edgeList.map((d) => ({ ...d }));
    const nodeData = nodes
    const linkData = edgeList
    const tickLimit = Math.max(30, Number(props.maxSimulationTicks) || 180)
    const alphaDecay = 1 - Math.pow(0.001, 1 / tickLimit)
    // console.log('linkData', linkData)

    // Create simulation
    simulation = d3
        .forceSimulation(nodeData)
        .alphaDecay(alphaDecay)
        .velocityDecay(0.35)
        .force(
            "link",
            d3
                .forceLink(linkData)
                .id((d) => d.id)
                .distance((d) => Math.max(20, Math.min(60, d.distance * 3)))
        )
        .force("charge", d3.forceManyBody().strength(-50))
        .force("center", d3.forceCenter(props.width / 2, props.height / 2))
        .force("collision", d3.forceCollide().radius(8));

    // Create links
    const link = g
        .append("g")
        .attr("class", "links")
        .selectAll("line")
        .data(linkData)
        .join("line")
        .attr("stroke", "#5f7ea3")
        .attr("stroke-opacity", props.linkOpacity)
        .attr("stroke-width", 1.5);

    // Create nodes
    const node = g
        .append("g")
        .attr("class", "nodes")
        .selectAll("circle")
        .data(nodeData)
        .join("circle")
        .attr("r", (d) => {
            const baseSize = props.nodeSize;
            return d.Degree ? baseSize + d.Degree / 20 : baseSize;
        })
        .attr("fill", (d) => getNodeFill(d.id))
        .attr("stroke", "#fff")
        .attr("stroke-width", 1.5)
        .call(drag(simulation));

    const renderNodeLabels = nodeData.length <= props.labelNodeLimit;
    const nodeLabelData = renderNodeLabels
        ? nodeData.filter((d) => residueLetterForNode(d.id) !== "")
        : [];
    const nodeLabels = g
        .append("g")
        .attr("class", "node-labels")
        .selectAll("text")
        .data(nodeLabelData)
        .join("text")
        .text((d) => residueLetterForNode(d.id))
        .attr("text-anchor", "middle")
        .attr("dy", "0.35em")
        .attr("font-size", "8px")
        .attr("font-weight", 700)
        .attr("fill", "#ffffff")
        .style("pointer-events", "none");

    // Tooltips
    nodeSelection = node
    node.append("title").text((d) => {
        if (props.nodeColors) return nodeTooltipText(d)
        let tooltip = getNodeTitle(d)
        const modificationState = modificationStateByPosition.value.get(Number(d.id));
        const stateLabel = modificationState === "both" ? "Phosphorylation & Mutation"
            : modificationState === "phosphorylation" ? "Phosphorylation"
            : modificationState === "mutation" ? "Mutation"
            : "Unmodified";
        tooltip += `\nType: ${stateLabel}`;
        if (d.Resname) tooltip += ` (${d.Resname})`;
        if (d.CombinedScore) tooltip += `\nScore: ${d.CombinedScore.toFixed(2)}`;
        if (d.Degree) tooltip += `\nDegree: ${d.Degree}`;
        return tooltip;
    });

    // Interactions
    node
        // .on("mouseenter", function (event, d) {
        //     hoveredNode.value = d;
        //     emit("node-hover", d);

        //     d3.select(this)
        //         .transition()
        //         .duration(200)
        //         .attr("r", +d3.select(this).attr("r") * 1.5)
        //         .attr("stroke-width", 3);

        //     link.attr("stroke-opacity", (l) =>
        //         l.source.id === d.id || l.target.id === d.id ? 0.8 : 0.1
        //     );
        // })
        // .on("mouseleave", function (event, d) {
        //     if (hoveredNode.value?.id === d.id) {
        //         hoveredNode.value = null;
        //     }

        //     d3.select(this)
        //         .transition()
        //         .duration(200)
        //         .attr("r", +d3.select(this).attr("r") / 1.5)
        //         .attr("stroke-width", 1.5);

        //     link.attr("stroke-opacity", props.linkOpacity);
        // })
        .on("click", function (event, d) {
            event.stopPropagation();
            const wasSelected = selectedNode.value?.id === d.id;
            if (wasSelected) {
                emit("node-deselect", d);
                selectedNode.value = null
                deselectNode(event.target, d)
            }
            if(previouslySelectedNode.value !== event.target) {
                if(previouslySelectedNode.value !== null) {
                    emit("node-deselect", d);
                    selectedNode.value = null
                    deselectNode(previouslySelectedNode.value, d)
                }
                emit("node-click", d);
                emit("node-select", d);
                selectedNode.value = d;
                previouslySelectedNode.value = event.target
                console.log('this', this)
                console.log('event', event)
                // d3.select(this)
                d3.select(event.target)
                    .transition()
                    .duration(200)
                    .attr("r", +d3.select(event.target).attr("r") * 1.5)
                    .attr("stroke-width", 3)

                link.attr("stroke-opacity", (l) =>
                    l.source.id === d.id || l.target.id === d.id ? 0.8 : 0.1
                )
            }
        });

    // Background click to deselect
    svg.on("click", (event) => {
        if (event.target === svg.node()) {
            if (selectedNode.value) {
                emit("node-deselect", selectedNode.value)
                deselectNode(previouslySelectedNode.value, selectedNode.value)
                selectedNode.value = null
                previouslySelectedNode.value = null
            }
            
            
        }
    });

    // Animation tick
    let tickCount = 0;
    simulation.on("tick", () => {
        link
            .attr("x1", (d) => d.source.x)
            .attr("y1", (d) => d.source.y)
            .attr("x2", (d) => d.target.x)
            .attr("y2", (d) => d.target.y);

        node.attr("cx", (d) => d.x).attr("cy", (d) => d.y);
        if (renderNodeLabels) {
            nodeLabels.attr("x", (d) => d.x).attr("y", (d) => d.y);
        }

        tickCount += 1;
        if (tickCount >= tickLimit) {
            simulation.stop();
        }
    });
    // visual effec of deselecting a node
    function deselectNode(nodeTarget, selectedNode) {
        d3.select(nodeTarget)
            .transition()
            .duration(200)
            .attr("r", +d3.select(nodeTarget).attr("r") / 1.5)
            .attr("stroke-width", 1.5)
        link.attr("stroke-opacity", (l) =>
            l.source.id === selectedNode.id || l.target.id === selectedNode.id ? 0.1 : 0.1
        )
    }
}

const zoomIn = () => {
    if (!svgSelection || !zoomBehavior) return
    svgSelection.transition().duration(200).call(zoomBehavior.scaleBy, 1.2)
}

const zoomOut = () => {
    if (!svgSelection || !zoomBehavior) return
    svgSelection.transition().duration(200).call(zoomBehavior.scaleBy, 0.8)
}

// TODO need to implement multiple residue selections
const selectResidue = (feature: any) => {
    console.log('selectResidue', feature)
    if (!networkContainer.value) return

    const svg = networkContainer.value.querySelector('svg.network-graph')
    if (!svg) return

    const start = Number(feature?.start ?? feature?.begin)
    const end = Number(feature?.end ?? feature?.start ?? feature?.begin)
    if (!Number.isFinite(start) || !Number.isFinite(end)) return

    const minRange = Math.min(start, end)
    const maxRange = Math.max(start, end)

    const nodesSelected = d3.select(svg).selectAll('.selected-node')
    if (nodesSelected.size() > 0) {
        nodesSelected
            .attr("r", (d) => {
                const baseSize = props.nodeSize;
                return d.Degree ? baseSize + d.Degree / 20 : baseSize;
            })
            .attr("stroke", "#fff")
            .attr("stroke-width", 1.5)
            .classed("selected-node", false)
    }

    d3.select(svg)
        .select('g.nodes')
        .selectAll('circle')
        .filter((d) => {
            const residueId = Number(d.id)
            return Number.isFinite(residueId) && residueId >= minRange && residueId <= maxRange
        })
        .attr("stroke", "red")
        .attr("stroke-width", 3)
        .classed("selected-node", true)
}
defineExpose({
    selectResidue
})
const drag = (simulation) => {
    function dragstarted(event) {
        if (!event.active) simulation.alphaTarget(0.3).restart();
        event.subject.fx = event.subject.x;
        event.subject.fy = event.subject.y;
    }

    function dragged(event) {
        event.subject.fx = event.x;
        event.subject.fy = event.y;
    }

    function dragended(event) {
        if (!event.active) simulation.alphaTarget(0);
        event.subject.fx = null;
        event.subject.fy = null;
    }

    return d3
        .drag()
        .on("start", dragstarted)
        .on("drag", dragged)
        .on("end", dragended);
};

// Watchers
watch(
    () => [
        props.width,
        props.height,
        props.edgeData,
        props.nodeData,
        props.sequence,
        props.modifications,
        props.distanceThreshold,
        props.maxSimulationTicks,
        props.labelNodeLimit,
    ],
    () => {
        if (simulation) simulation.stop();
        draw();
    },
    { deep: true }
);

watch(() => [props.nodeColors, props.defaultNodeColor, props.nodeTooltips], applyNodeStyles)

// Lifecycle
onMounted(() => {
    draw();
    if (window && "ResizeObserver" in window) {
        resizeObserver = new ResizeObserver(() => {
            if (resizeRafId !== null) {
                cancelAnimationFrame(resizeRafId);
            }
            resizeRafId = requestAnimationFrame(() => {
                if (simulation) simulation.stop();
                draw();
                resizeRafId = null;
            });
        });
        if (networkContainer.value?.parentElement) {
            resizeObserver.observe(networkContainer.value.parentElement);
        }
    }
});

onBeforeUnmount(() => {
    if (simulation) simulation.stop();
    if (resizeRafId !== null) {
        cancelAnimationFrame(resizeRafId);
        resizeRafId = null;
    }
    if (resizeObserver && networkContainer.value?.parentElement) {
        resizeObserver.unobserve(networkContainer.value.parentElement);
    }
});
</script>

<template lang="pug">
v-container(:fluid="true")
    div.network-wrapper
        div.network-component
            div.zoom-controls
                button.zoom-btn(type="button" @click="zoomIn" aria-label="Zoom in") +
                button.zoom-btn(type="button" @click="zoomOut" aria-label="Zoom out") -
            //- div.selected-node-info(v-if="selectedNode")
            //-     h3 Selected Node: {{ selectedNode.id }}
            div(ref="networkContainer")
        div.node-legend
            div.legend-item
                span.legend-swatch.legend-free
                span.legend-label Unmodified
            div.legend-item
                span.legend-swatch.legend-phosphorylation
                span.legend-label Phosphorylation
            div.legend-item
                span.legend-swatch.legend-mutation
                span.legend-label Mutation
            div.legend-item
                span.legend-swatch.legend-both
                span.legend-label Phosphorylation & Mutation
        p.selected-node-title(v-if="selectedNodeTitle") Selected node: {{ selectedNodeTitle }}
</template>

<style scoped>
.network-wrapper {
    display: flex;
    flex-direction: column;
    gap: 10px;
}

.network-component {
    position: relative;
}

.zoom-controls {
    position: absolute;
    top: 8px;
    right: 8px;
    z-index: 5;
    display: flex;
    gap: 6px;
}

.zoom-btn {
    width: 30px;
    height: 30px;
    border: 1px solid #97aac3;
    border-radius: 6px;
    background: #ffffff;
    color: #264a73;
    font-size: 18px;
    font-weight: 700;
    line-height: 1;
    cursor: pointer;
}

.zoom-btn:hover {
    background: #edf3fb;
}

.node-legend {
    display: flex;
    flex-direction: row;
    flex-wrap: wrap;
    gap: 8px 16px;
    border: 1px solid #d1dae6;
    border-radius: 8px;
    padding: 8px 12px;
    font-size: 12px;
    color: #334155;
    background: #f8fafc;
}

.legend-item {
    display: flex;
    align-items: center;
    gap: 7px;
}

.legend-swatch {
    display: inline-block;
    width: 12px;
    height: 12px;
    border-radius: 50%;
    flex-shrink: 0;
}

.legend-free          { background: #64748b; }
.legend-phosphorylation { background: #e85d04; }
.legend-mutation       { background: #7b2cbf; }
.legend-both          { background: #16a34a; }

.selected-node-title {
    margin: 2px 2px 0;
    font-size: 12px;
    color: #1e3a5f;
    font-weight: 600;
}
</style>
