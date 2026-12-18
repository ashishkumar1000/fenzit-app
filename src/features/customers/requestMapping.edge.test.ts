/**
 * requestMapping edge shapes:
 *
 *  - create payload omits optional address/city/details and each optional
 *    structured key independently when absent, while keeping coordinates;
 *  - a located seed reconstructs a snapshot with null text fields preserved
 *    as nulls (not dropped), and a manual seed has no snapshot.
 */
import {
  buildCustomerUpdatePatch,
  toCreateCustomerRequest,
  toCustomerFormSeed,
} from "./requestMapping";
import type { CustomerDetail } from "../../services";

function detail(overrides: Partial<CustomerDetail> = {}): CustomerDetail {
  return {
    id: "cust-1",
    name: "Priya Sharma",
    countryCode: "+91",
    phoneNumber: "9876543210",
    address: null,
    city: null,
    formattedAddress: null,
    pincode: null,
    latitude: 12.9716,
    longitude: 77.5946,
    placeId: null,
    addressDetails: null,
    createdVia: "manual",
    createdAt: "2026-06-21T00:00:00Z",
    tenantId: "t-1",
    jobHistory: { data: [], nextCursor: null, hasMore: false },
    ...overrides,
  };
}

describe("toCreateCustomerRequest edges", () => {
  it("omits every empty optional field and sends only name + dial code + phone", () => {
    const payload = toCreateCustomerRequest({
      name: "Ramesh",
      phone: "9876543210",
      city: "",
      area: "",
      address: "",
    });
    expect(payload).toEqual({
      name: "Ramesh",
      countryCode: "+91",
      phoneNumber: "9876543210",
    });
  });

  it("sends a pin with bare coordinates but no formattedAddress, pincode or placeId", () => {
    const payload = toCreateCustomerRequest({
      name: "Ramesh",
      phone: "9876543210",
      city: "Pune",
      area: "",
      address: "12 MG Road",
      addressDetails: "Flat 3B",
      latitude: 18.559,
      longitude: 73.7868,
    });
    expect(payload).toEqual({
      name: "Ramesh",
      countryCode: "+91",
      phoneNumber: "9876543210",
      city: "Pune",
      address: "12 MG Road",
      addressDetails: "Flat 3B",
      latitude: 18.559,
      longitude: 73.7868,
    });
  });

  it("merges area alone when street is blank", () => {
    const payload = toCreateCustomerRequest({
      name: "Ramesh",
      phone: "9876543210",
      city: "",
      area: "560001",
      address: "",
    });
    expect(payload).toMatchObject({ address: "560001" });
  });
});

describe("toCustomerFormSeed edges", () => {
  it("reconstructs a snapshot with null text fields from a bare pin", () => {
    const seed = toCustomerFormSeed(detail());
    expect(seed.snapshot).toEqual({
      formattedAddress: null,
      pincode: null,
      latitude: 12.9716,
      longitude: 77.5946,
      placeId: null,
    });
    expect(seed.city).toBe("");
    expect(seed.addressDetails).toBe("");
    expect(seed.street).toBe("");
    // The preview line falls back to coordinates only when a snapshot exists.
    expect(seed.previewLine).toBe("12.97160, 77.59460");
  });

  it("a coordinate-less row seeds no snapshot and an empty preview", () => {
    const seed = toCustomerFormSeed(
      detail({ latitude: null, longitude: null })
    );
    expect(seed.snapshot).toBeNull();
    expect(seed.previewLine).toBe("");
  });

  it("a manual pick over an unpinned baseline is an empty diff", () => {
    const seed = toCustomerFormSeed(
      detail({ latitude: null, longitude: null })
    );
    expect(
      buildCustomerUpdatePatch(
        {
          name: seed.name,
          street: seed.street,
          area: seed.area,
          city: seed.city,
          addressDetails: seed.addressDetails,
          snapshot: null,
        },
        seed.baseline
      )
    ).toEqual({});
  });
});
