import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AxiosError } from 'axios';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HeaderLogoCard } from './HeaderLogoCard';
import { BrandMark } from '../../app/BrandMark';
import { readLogoFile } from './branding.api';

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), delete: vi.fn() }));
vi.mock('../../api/client', () => ({ apiClient: api }));

const PNG = 'data:image/png;base64,iVBORw0KGgo=';

function wrap(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

const file = (name: string, type: string, size = 10) => new File([new Uint8Array(size)], name, { type });

describe('Header logo', () => {
  beforeEach(() => {
    api.get.mockReset().mockResolvedValue({ data: { logoDataUrl: null } });
    api.put.mockReset().mockResolvedValue({ data: { logoDataUrl: PNG } });
    api.delete.mockReset().mockResolvedValue({ data: { logoDataUrl: null } });
  });
  afterEach(cleanup);

  it('shows the built-in logo until one is chosen', async () => {
    wrap(<BrandMark size={22} />);
    expect(await screen.findByAltText('Logo')).toHaveAttribute('src', '/logo.svg');
  });

  it('shows the logo an admin chose', async () => {
    api.get.mockResolvedValue({ data: { logoDataUrl: PNG } });
    wrap(<BrandMark size={22} />);
    await waitFor(() => expect(screen.getByAltText('Logo')).toHaveAttribute('src', PNG));
  });

  it('uploads a chosen image and then offers to go back to the default', async () => {
    wrap(<HeaderLogoCard />);
    fireEvent.change(await screen.findByLabelText('Logo image file'), { target: { files: [file('logo.png', 'image/png')] } });

    await waitFor(() => expect(api.put).toHaveBeenCalledWith('/branding/logo', { dataUrl: expect.stringMatching(/^data:image\/png;base64,/) }));
    expect(await screen.findByRole('button', { name: 'Use the default logo' })).toBeInTheDocument();
  });

  it('goes back to the default logo', async () => {
    api.get.mockResolvedValue({ data: { logoDataUrl: PNG } });
    wrap(<HeaderLogoCard />);
    fireEvent.click(await screen.findByRole('button', { name: 'Use the default logo' }));

    await waitFor(() => expect(api.delete).toHaveBeenCalledWith('/branding/logo'));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Use the default logo' })).not.toBeInTheDocument());
  });

  it('refuses a file that is not a PNG, JPEG or WebP, without sending it', async () => {
    wrap(<HeaderLogoCard />);
    fireEvent.change(await screen.findByLabelText('Logo image file'), { target: { files: [file('logo.svg', 'image/svg+xml')] } });

    expect(await screen.findByText('Choose a PNG, JPEG or WebP image.')).toBeInTheDocument();
    expect(api.put).not.toHaveBeenCalled();
  });

  it('refuses an image over the size limit', async () => {
    await expect(readLogoFile(file('big.png', 'image/png', 300 * 1024))).rejects.toThrow('smaller than 256 KB');
  });

  it('shows the API message when the upload is rejected', async () => {
    api.put.mockRejectedValue(new AxiosError('Bad Request', '400', undefined, undefined, { status: 400, data: 'The logo image is not valid.' } as never));
    wrap(<HeaderLogoCard />);
    fireEvent.change(await screen.findByLabelText('Logo image file'), { target: { files: [file('logo.png', 'image/png')] } });

    expect(await screen.findByText('The logo image is not valid.')).toBeInTheDocument();
  });
});
