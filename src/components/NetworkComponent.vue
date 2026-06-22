<script setup lang="ts">
import { ref, watch, onMounted, onBeforeUnmount, computed, useTemplateRef } from "vue";
import * as d3 from "d3";

// Define component props
const props = defineProps({
    width: { type: Number, default: 800 },
    height: { type: Number, default: 600 },
    edgeData: { type: Array, default: () => [] },
    nodeData: { type: Array, default: () => [] },
    distanceThreshold: { type: Number, default: 8 },
    background: { type: String, default: "#ffffff" },
    showMetadataPanel: { type: Boolean, default: false },
    nodeSize: { type: Number, default: 5 },
    linkOpacity: { type: Number, default: 0.3 },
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
    const zoom = d3.zoom()
        .scaleExtent([0.1, 10]) // Min and max zoom levels
        .on('zoom', (event) => {
            g.attr('transform', event.transform);
        });
    
    svg.call(zoom);
    
    const { nodes, edgeList } = processNetworkData();
    // console.log("Processed nodes:", nodes);
    // console.log("Processed links:", edgeList);
    // const nodeData = nodes.map((d) => ({ ...d }));
    // const linkData = edgeList.map((d) => ({ ...d }));
    const nodeData = nodes
    const linkData = edgeList
    // console.log('linkData', linkData)

    // Create simulation
    simulation = d3
        .forceSimulation(nodeData)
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
        .attr("stroke", "#999")
        .attr("stroke-opacity", props.linkOpacity)
        .attr("stroke-width", 1);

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
        .attr("fill", (d) => {
            return d.CombinedScore != null
                ? colorScale.value(d.CombinedScore)
                : colorScale.value(d.group || 0);
        })
        .attr("stroke", "#fff")
        .attr("stroke-width", 1.5)
        .call(drag(simulation));

    // Tooltips
    node.append("title").text((d) => {
        let tooltip = `Residue ${d.id}`;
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
    simulation.on("tick", () => {
        link
            .attr("x1", (d) => d.source.x)
            .attr("y1", (d) => d.source.y)
            .attr("x2", (d) => d.target.x)
            .attr("y2", (d) => d.target.y);

        node.attr("cx", (d) => d.x).attr("cy", (d) => d.y);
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
        props.distanceThreshold,
    ],
    () => {
        if (simulation) simulation.stop();
        draw();
    },
    { deep: true }
);

// Lifecycle
onMounted(() => {
    draw();
    if (window && "ResizeObserver" in window) {
        resizeObserver = new ResizeObserver(() => {
            if (simulation) simulation.stop();
            draw();
        });
        if (networkContainer.value?.parentElement) {
            resizeObserver.observe(networkContainer.value.parentElement);
        }
    }
});

onBeforeUnmount(() => {
    if (simulation) simulation.stop();
    if (resizeObserver && networkContainer.value?.parentElement) {
        resizeObserver.unobserve(networkContainer.value.parentElement);
    }
});
</script>

<template lang="pug">
    div.network-component
        //- div.selected-node-info(v-if="selectedNode")
        //-     h3 Selected Node: {{ selectedNode.id }}
        div(ref="networkContainer")
    //- div.selected-node-info(v-if="currentNode")
    //-     h3 Selected Node: {{ currentNode.id }}
</template>

<style scoped>
</style>
