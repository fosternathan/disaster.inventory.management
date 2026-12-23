import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FluentProvider, webLightTheme } from '@fluentui/react-components'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BarcodeScanner } from './BarcodeScanner'

const stop = vi.fn()
const getUserMedia = vi.fn()
const wrap = (props: Partial<React.ComponentProps<typeof BarcodeScanner>> = {}) => {
  const onScan = vi.fn()
  const onClose = vi.fn()
  render(<FluentProvider theme={webLightTheme}><BarcodeScanner onScan={onScan} onClose={onClose} {...props} /></FluentProvider>)
  return { onScan, onClose }
}

beforeEach(() => {
  stop.mockClear()
  getUserMedia.mockReset().mockResolvedValue({ getTracks: () => [{ stop }] })
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true })
  HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined)
})
afterEach(() => { cleanup(); delete (globalThis as { BarcodeDetector?: unknown }).BarcodeDetector })

describe('BarcodeScanner', () => {
  it("asks for the back camera and reports the first barcode the browser's detector reads", async () => {
    ;(globalThis as { BarcodeDetector?: unknown }).BarcodeDetector = class { detect = vi.fn().mockResolvedValue([{ rawValue: '794600000022' }]) }
    const { onScan } = wrap()
    await waitFor(() => expect(onScan).toHaveBeenCalledWith('794600000022'))
    expect(getUserMedia).toHaveBeenCalledWith({ video: { facingMode: { ideal: 'environment' } }, audio: false })
    expect(onScan).toHaveBeenCalledTimes(1)
  })

  it('turns the camera off when it is closed', async () => {
    ;(globalThis as { BarcodeDetector?: unknown }).BarcodeDetector = class { detect = vi.fn().mockResolvedValue([]) }
    const { onClose } = wrap()
    await waitFor(() => expect(getUserMedia).toHaveBeenCalled())
    await userEvent.setup().click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onClose).toHaveBeenCalled()
    cleanup()
    expect(stop).toHaveBeenCalled()
  })

  it('tells the person how to carry on when camera access is blocked', async () => {
    getUserMedia.mockRejectedValue(Object.assign(new Error('no'), { name: 'NotAllowedError' }))
    wrap()
    expect(await screen.findByText(/Camera access was blocked/)).toBeInTheDocument()
  })

  it('says so when the camera cannot start for another reason', async () => {
    getUserMedia.mockRejectedValue(new Error('busy'))
    wrap()
    expect(await screen.findByText(/camera could not be started/)).toBeInTheDocument()
  })
})
