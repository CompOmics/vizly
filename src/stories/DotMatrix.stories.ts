import type { Meta, StoryObj } from '@storybook/vue3'
import DotMatrix from '../components/DotMatrix.vue'
import { defaultModificationColors } from '../utils/modificationColors'
import { SAMPLE_SEQUENCE, SAMPLE_MATRIX_MODIFICATIONS } from './sampleData'

const meta: Meta<typeof DotMatrix> = {
    title: 'Components/DotMatrix',
    component: DotMatrix,
    tags: ['autodocs'],
    argTypes: {
        showXAxis: { control: 'boolean' },
        rowLabel:  { control: 'text' },
    },
}

export default meta
type Story = StoryObj<typeof DotMatrix>

export const Default: Story = {
    args: {
        sequence:           SAMPLE_SEQUENCE,
        modifications:      SAMPLE_MATRIX_MODIFICATIONS,
        modificationColors: defaultModificationColors,
        showXAxis:          true,
        rowLabel:           'Modification',
    },
}

export const NoAxis: Story = {
    args: {
        sequence:           SAMPLE_SEQUENCE,
        modifications:      SAMPLE_MATRIX_MODIFICATIONS,
        modificationColors: defaultModificationColors,
        showXAxis:          false,
        rowLabel:           'Modification',
    },
}
