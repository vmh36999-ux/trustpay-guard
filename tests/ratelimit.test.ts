
import {
    afterEach,
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from "vitest";

const { mockRedisClient, mockCreateClient } = vi.hoisted(() => {
    const client: {
        isOpen: boolean;
        connect: ReturnType<typeof vi.fn>;
        eval: ReturnType<typeof vi.fn>;
    } = {
        isOpen: false,
        connect: vi.fn(),
        eval: vi.fn(),
    };

    return {
        mockRedisClient: client,
        mockCreateClient: vi.fn(() => client),
    };
});

vi.mock("redis", () => ({
    createClient: mockCreateClient,
}));

describe("rateLimitInfo", () => {
    beforeEach(() => {
        vi.resetModules();
        vi.clearAllMocks();

        mockRedisClient.isOpen = false;

        mockRedisClient.connect.mockImplementation(async () => {
            mockRedisClient.isOpen = true;
            return mockRedisClient;
        });

        mockRedisClient.eval.mockResolvedValue([1, 0]);

        vi.stubEnv(
            "REDIS_URL",
            "redis://:test-password@127.0.0.1:6379",
        );
    });

    afterEach(() => {
        vi.unstubAllEnvs();
        vi.restoreAllMocks();
    });

    it("allows a request within the configured limit", async () => {
        const { rateLimitInfo } = await import("@/lib/ratelimit");

        const result = await rateLimitInfo("test-user", 5, 60);

        expect(result).toEqual({
            ok: true,
            retryAfter: 0,
        });

        expect(mockCreateClient).toHaveBeenCalledOnce();
        expect(mockRedisClient.connect).toHaveBeenCalledOnce();
        expect(mockRedisClient.eval).toHaveBeenCalledOnce();
    });

    it("blocks a request when Redis reports the limit was exceeded", async () => {
        mockRedisClient.eval.mockResolvedValue([0, 15]);

        const { rateLimitInfo } = await import("@/lib/ratelimit");

        const result = await rateLimitInfo("test-user", 1, 60);

        expect(result).toEqual({
            ok: false,
            retryAfter: 15,
        });
    });

    it("fails open when Redis connection fails", async () => {
        mockRedisClient.connect.mockRejectedValue(
            new Error("Redis connection failed"),
        );

        const consoleError = vi
            .spyOn(console, "error")
            .mockImplementation(() => { });

        const { rateLimitInfo } = await import("@/lib/ratelimit");

        const result = await rateLimitInfo("test-user", 5, 60);

        expect(result).toEqual({
            ok: true,
            retryAfter: 0,
        });

        expect(consoleError).toHaveBeenCalledOnce();
    });

    it("uses in-memory fallback when REDIS_URL is not configured", async () => {
        vi.stubEnv("REDIS_URL", "");

        const { rateLimitInfo } = await import("@/lib/ratelimit");

        const firstRequest = await rateLimitInfo(
            "fallback-user",
            1,
            60,
        );

        const secondRequest = await rateLimitInfo(
            "fallback-user",
            1,
            60,
        );

        expect(firstRequest.ok).toBe(true);
        expect(secondRequest.ok).toBe(false);
        expect(secondRequest.retryAfter).toBeGreaterThan(0);

        expect(mockCreateClient).not.toHaveBeenCalled();
    });

    it("rejects invalid rate limit configuration", async () => {
        const { rateLimitInfo } = await import("@/lib/ratelimit");

        await expect(
            rateLimitInfo("test-user", 0, 60),
        ).rejects.toThrow("Rate limit configuration không hợp lệ");

        await expect(
            rateLimitInfo("test-user", 5, 0),
        ).rejects.toThrow("Rate limit configuration không hợp lệ");
    });
});
