import { reactive } from 'vue'

// peptide [start, end]
const chosenPeptide = reactive([0,0])
// modification [position, position] — set when a single PTM site is explicitly selected
const chosenModification = reactive([0, 0])

export const setHighlightedPeptideService = () => {
    function setPeptide(peptide) {
        console.log('chosen peptide', peptide)
        const start = Number(peptide?.peptide_start ?? peptide?.start ?? peptide?.uniprot_position)
        const end = Number(peptide?.peptide_end ?? peptide?.end ?? peptide?.uniprot_position)

        if (!Number.isFinite(start) || !Number.isFinite(end)) return

        chosenPeptide[0] = Math.min(start, end)
        chosenPeptide[1] = Math.max(start, end)
    }

    function clearPeptide() {
        chosenPeptide[0] = 0
        chosenPeptide[1] = 0
    }

    function setModification(modification) {
        const position = Number(modification?.uniprot_position ?? modification?.position)
        if (!Number.isFinite(position)) return
        chosenModification[0] = position
        chosenModification[1] = position
    }

    function clearModification() {
        chosenModification[0] = 0
        chosenModification[1] = 0
    }

    return {
        chosenPeptide,
        setPeptide,
        clearPeptide,
        chosenModification,
        setModification,
        clearModification,
    }
}
