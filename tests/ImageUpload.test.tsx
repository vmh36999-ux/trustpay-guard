
/**
 * @vitest-environment jsdom
 */

import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from "vitest";

import {
    act,
    cleanup,
    fireEvent,
    render,
    screen,
    waitFor,
} from "@testing-library/react";

import ImageUpload from "@/components/ImageUpload";

const { compressImageMock } = vi.hoisted(() => ({
    compressImageMock: vi.fn(),
}));

vi.mock("@/lib/clientImage", async (importOriginal) => {
    const actual =
        await importOriginal<typeof import("@/lib/clientImage")>();

    return {
        ...actual,
        compressImage: compressImageMock,
    };
});

const createObjectURLMock = vi.fn();

let originalCreateObjectURL: PropertyDescriptor | undefined;

function makeFile(
    name = "payment.png",
    type = "image/png",
) {
    return new File(
        ["fake-image-content"],
        name,
        { type },
    );
}

function getFileInput(container: HTMLElement) {
    const input = container.querySelector<HTMLInputElement>(
        'input[type="file"]',
    );

    if (!input) {
        throw new Error("Không tìm thấy input file");
    }

    return input;
}

beforeEach(() => {
    compressImageMock.mockReset();
    createObjectURLMock.mockReset();

    createObjectURLMock.mockReturnValue("blob:preview");

    originalCreateObjectURL =
        Object.getOwnPropertyDescriptor(URL, "createObjectURL");

    Object.defineProperty(URL, "createObjectURL", {
        configurable: true,
        writable: true,
        value: createObjectURLMock,
    });
});

afterEach(() => {
    cleanup();

    if (originalCreateObjectURL) {
        Object.defineProperty(
            URL,
            "createObjectURL",
            originalCreateObjectURL,
        );
    } else {
        Reflect.deleteProperty(URL, "createObjectURL");
    }

    vi.restoreAllMocks();
});

describe("ImageUpload", () => {
    it("hiển thị nút chọn ảnh và input đúng định dạng", () => {
        const { container } = render(
            <ImageUpload onReady={vi.fn()} />,
        );

        expect(
            screen.getByText("📷 Chọn / chụp ảnh"),
        ).toBeTruthy();

        const input = getFileInput(container);

        expect(input.type).toBe("file");
        expect(input.accept).toContain("image/png");
        expect(input.accept).toContain("image/jpeg");
        expect(input.accept).toContain("image/webp");
    });

    it("nén ảnh thành công và gọi onReady", async () => {
        compressImageMock.mockResolvedValue(
            "compressed-base64-data",
        );

        const onReady = vi.fn();
        const file = makeFile();

        const { container } = render(
            <ImageUpload onReady={onReady} />,
        );

        const input = getFileInput(container);

        fireEvent.change(input, {
            target: {
                files: [file],
            },
        });

        // Chờ compressImage hoàn tất và callback được gọi.
        await waitFor(() => {
            expect(onReady).toHaveBeenCalledWith(
                "compressed-base64-data",
                "blob:preview",
                file,
            );
        });

        expect(compressImageMock).toHaveBeenCalledTimes(1);
        expect(compressImageMock).toHaveBeenCalledWith(file);

        expect(createObjectURLMock).toHaveBeenCalledTimes(1);
        expect(createObjectURLMock).toHaveBeenCalledWith(file);

        // Cho phép chọn lại chính file vừa chọn.
        expect(input.value).toBe("");
    });

    it("hiển thị trạng thái busy trong khi nén ảnh", async () => {
        let resolveCompression!: (value: string) => void;

        compressImageMock.mockReturnValue(
            new Promise<string>((resolve) => {
                resolveCompression = resolve;
            }),
        );

        const { container } = render(
            <ImageUpload onReady={vi.fn()} />,
        );

        const input = getFileInput(container);

        fireEvent.change(input, {
            target: {
                files: [makeFile()],
            },
        });

        expect(
            screen.getByText("Đang xử lý ảnh…"),
        ).toBeTruthy();

        expect(input.disabled).toBe(true);

        await act(async () => {
            resolveCompression("compressed-data");
        });

        await waitFor(() => {
            expect(
                screen.getByText("📷 Chọn / chụp ảnh"),
            ).toBeTruthy();
        });

        expect(input.disabled).toBe(false);
    });

    it("gọi onError khi nén ảnh thất bại", async () => {
        compressImageMock.mockRejectedValue(
            new Error("Unsupported image"),
        );

        const onReady = vi.fn();
        const onError = vi.fn();

        const { container } = render(
            <ImageUpload
                onReady={onReady}
                onError={onError}
            />,
        );

        const input = getFileInput(container);

        fireEvent.change(input, {
            target: {
                files: [makeFile()],
            },
        });

        // Lỗi generic được component chuyển thành thông báo dễ hiểu.
        await waitFor(() => {
            expect(onError).toHaveBeenCalledWith(
                "Không đọc được ảnh. Hãy thử ảnh khác.",
            );
        });

        expect(compressImageMock).toHaveBeenCalledTimes(1);
        expect(onReady).not.toHaveBeenCalled();
        expect(createObjectURLMock).not.toHaveBeenCalled();
    });

    it("không xử lý file khi component bị disabled", () => {
        const onReady = vi.fn();
        const onError = vi.fn();

        const { container } = render(
            <ImageUpload
                onReady={onReady}
                onError={onError}
                disabled
            />,
        );

        const input = getFileInput(container);

        expect(input.disabled).toBe(true);
        expect(compressImageMock).not.toHaveBeenCalled();
        expect(onReady).not.toHaveBeenCalled();
        expect(onError).not.toHaveBeenCalled();
    });
});
