export const sampleVastuReportData = {
    "status": "success",
    "timestamp": "2026-01-11T21:33:30.099764",
    "input_summary": {
        "project_name": "testing level 1",
        "project_location": "Tambaram MTC Depot, East Tambaram, Tambaram, Chengalpattu, Tamil Nadu, 600059, India",
        "coordinates": {
            "latitude": 12.0,
            "longitude": 80.0
        },
        "floors": 1,
        "total_rooms": 11,
        "total_area_sqm": 90.46
    },
    "vastu_scores": {
        "final_score": 34.9,
        "rating": "Poor",
        "placement_score": 48.9,
        "entrance_score": 50.0,
        "element_balance_score": 78.2
    },
    "summary": {
        "total_rooms": 11,
        "rooms_ideal_placement": 1,
        "rooms_good_placement": 3,
        "rooms_avoid_placement": 3,
        "rooms_neutral_placement": 4,
        "room_placement_details": {
            "ideal_rooms": [
                {
                    "room_id": "a-1763627719352-d12v5l4v",
                    "room_name": "Toilet",
                    "room_type": "bathroom",
                    "direction": "West",
                    "area_sqm": 3.36
                }
            ],
            "good_rooms": [
                {
                    "room_id": "a-1763627451997-ztwroamh",
                    "room_name": "Bedroom",
                    "room_type": "bedroom",
                    "direction": "Northwest",
                    "area_sqm": 14.08
                },
                {
                    "room_id": "a-1763627755590-1qhel2qs",
                    "room_name": "Utility",
                    "room_type": "other",
                    "direction": "West",
                    "area_sqm": 4.19
                },
                {
                    "room_id": "a-1763628025813-fyqoq10s",
                    "room_name": "Dining Room",
                    "room_type": "other",
                    "direction": "West",
                    "area_sqm": 16.23
                }
            ],
            "avoid_rooms": [
                {
                    "room_id": "a-1763627253156-r0lm03it",
                    "room_name": "Bedroom",
                    "room_type": "bedroom",
                    "direction": "Northeast",
                    "area_sqm": 12.45
                },
                {
                    "room_id": "a-1763627285219-r8huyu9u",
                    "room_name": "Toilet",
                    "room_type": "bathroom",
                    "direction": "Northeast",
                    "area_sqm": 3.64
                },
                {
                    "room_id": "a-1763627851002-mpp4kfmx",
                    "room_name": "Kitchen",
                    "room_type": "kitchen",
                    "direction": "Southwest",
                    "area_sqm": 8.13
                }
            ],
            "neutral_rooms": [
                {
                    "room_id": "a-1763626978829-za8fajy1",
                    "room_name": "Sitout",
                    "room_type": "other",
                    "direction": "Southeast",
                    "area_sqm": 5.88
                },
                {
                    "room_id": "a-1763627091473-vhr8tqkp",
                    "room_name": "Living Room",
                    "room_type": "living_room",
                    "direction": "Southeast",
                    "area_sqm": 14.7
                },
                {
                    "room_id": "a-1763627392310-k1tx4c67",
                    "room_name": "Sitout",
                    "room_type": "other",
                    "direction": "North",
                    "area_sqm": 3.6
                },
                {
                    "room_id": "a-1763627916175-ig92l8kz",
                    "room_name": "Pooja",
                    "room_type": "other",
                    "direction": "Southwest",
                    "area_sqm": 4.2
                }
            ]
        },
        "main_entrance_found": false,
        "main_entrance_details": {},
        "energy_flow_analysis": {
            "ne_light": {
                "status": false,
                "details": {
                    "total_rooms_in_ne": 2,
                    "total_area_in_ne": 16.09,
                    "rooms": [],
                    "prohibited_rooms": [
                        {
                            "room_name": "Bedroom",
                            "room_type": "bedroom",
                            "area_sqm": 12.45,
                            "issue": "bedroom should not be in Northeast"
                        },
                        {
                            "room_name": "Toilet",
                            "room_type": "bathroom",
                            "area_sqm": 3.64,
                            "issue": "bathroom should not be in Northeast"
                        }
                    ],
                    "has_prohibited_rooms": true,
                    "recommendation": "Northeast should have only light, open spaces like gardens, pooja rooms, or water features."
                },
                "compliance": "✗ Non-Compliant"
            },
            "sw_heavy": {
                "status": false,
                "details": {
                    "total_rooms_in_sw": 2,
                    "total_area_in_sw": 12.33,
                    "rooms": [],
                    "ideal_rooms": [],
                    "prohibited_rooms": [
                        {
                            "room_name": "Kitchen",
                            "room_type": "kitchen",
                            "area_sqm": 8.13,
                            "weight": 6.5,
                            "status": "Prohibited",
                            "issue": "kitchen should not be in Southwest"
                        }
                    ],
                    "other_rooms": [
                        {
                            "room_name": "Pooja",
                            "room_type": "other",
                            "area_sqm": 4.2,
                            "weight": 1.68,
                            "status": "Neutral"
                        }
                    ],
                    "has_ideal_rooms": false,
                    "has_prohibited_rooms": true,
                    "recommendation": "Southwest should have heavy/important rooms like master bedroom or storage."
                },
                "compliance": "✗ Non-Compliant"
            },
            "se_has_fire": {
                "status": false,
                "details": {
                    "total_rooms_in_se": 2,
                    "total_area_in_se": 20.58,
                    "rooms": [],
                    "fire_rooms": [],
                    "water_rooms": [],
                    "other_rooms": [
                        {
                            "room_name": "Sitout",
                            "room_type": "other",
                            "area_sqm": 5.88,
                            "element": "Fire",
                            "status": "Neutral"
                        },
                        {
                            "room_name": "Living Room",
                            "room_type": "living_room",
                            "area_sqm": 14.7,
                            "element": "Fire",
                            "status": "Neutral"
                        }
                    ],
                    "has_fire_room": false,
                    "has_water_rooms": false,
                    "recommendation": "Southeast should have kitchen (fire element)."
                },
                "compliance": "✗ Non-Compliant"
            },
            "brahmasthan_empty": {
                "status": true,
                "details": {
                    "total_rooms_in_center": 2,
                    "total_area_in_center": 20.43,
                    "rooms": [],
                    "prohibited_rooms": [],
                    "allowed_rooms": [
                        {
                            "room_name": "Pooja",
                            "room_type": "other",
                            "area_sqm": 4.2,
                            "distance_from_center": 1.8,
                            "status": "Allowed"
                        },
                        {
                            "room_name": "Dining Room",
                            "room_type": "other",
                            "area_sqm": 16.23,
                            "distance_from_center": 0.03,
                            "status": "Allowed"
                        }
                    ],
                    "has_prohibited_rooms": false,
                    "recommendation": "Center has acceptable rooms."
                },
                "compliance": "✓ Compliant"
            }
        },
        "element_analysis": {
            "element_distribution": {
                "Earth": 13.63,
                "Water": 17.79,
                "Fire": 22.75,
                "Air": 15.56,
                "Space": 30.27
            },
            "element_details": {
                "Earth": {
                    "actual_percentage": 13.63,
                    "ideal_percentage": 25.0,
                    "deviation": 11.37,
                    "actual_area_sqm": 12.33,
                    "ideal_area_sqm": 22.62,
                    "rooms_count": 2,
                    "rooms": [
                        {
                            "room_name": "Kitchen",
                            "room_type": "kitchen",
                            "area_sqm": 8.13,
                            "direction": "Southwest"
                        },
                        {
                            "room_name": "Pooja",
                            "room_type": "other",
                            "area_sqm": 4.2,
                            "direction": "Southwest"
                        }
                    ]
                },
                "Water": {
                    "actual_percentage": 17.79,
                    "ideal_percentage": 20.0,
                    "deviation": 2.21,
                    "actual_area_sqm": 16.09,
                    "ideal_area_sqm": 18.09,
                    "rooms_count": 2,
                    "rooms": [
                        {
                            "room_name": "Bedroom",
                            "room_type": "bedroom",
                            "area_sqm": 12.45,
                            "direction": "Northeast"
                        },
                        {
                            "room_name": "Toilet",
                            "room_type": "bathroom",
                            "area_sqm": 3.64,
                            "direction": "Northeast"
                        }
                    ]
                },
                "Fire": {
                    "actual_percentage": 22.75,
                    "ideal_percentage": 15.0,
                    "deviation": 7.75,
                    "actual_area_sqm": 20.58,
                    "ideal_area_sqm": 13.57,
                    "rooms_count": 2,
                    "rooms": [
                        {
                            "room_name": "Sitout",
                            "room_type": "other",
                            "area_sqm": 5.88,
                            "direction": "Southeast"
                        },
                        {
                            "room_name": "Living Room",
                            "room_type": "living_room",
                            "area_sqm": 14.7,
                            "direction": "Southeast"
                        }
                    ]
                },
                "Air": {
                    "actual_percentage": 15.56,
                    "ideal_percentage": 15.0,
                    "deviation": 0.56,
                    "actual_area_sqm": 14.08,
                    "ideal_area_sqm": 13.57,
                    "rooms_count": 1,
                    "rooms": [
                        {
                            "room_name": "Bedroom",
                            "room_type": "bedroom",
                            "area_sqm": 14.08,
                            "direction": "Northwest"
                        }
                    ]
                },
                "Space": {
                    "actual_percentage": 30.27,
                    "ideal_percentage": 25.0,
                    "deviation": 5.27,
                    "actual_area_sqm": 27.38,
                    "ideal_area_sqm": 22.62,
                    "rooms_count": 4,
                    "rooms": [
                        {
                            "room_name": "Sitout",
                            "room_type": "other",
                            "area_sqm": 3.6,
                            "direction": "North"
                        },
                        {
                            "room_name": "Toilet",
                            "room_type": "bathroom",
                            "area_sqm": 3.36,
                            "direction": "West"
                        },
                        {
                            "room_name": "Utility",
                            "room_type": "other",
                            "area_sqm": 4.19,
                            "direction": "West"
                        },
                        {
                            "room_name": "Dining Room",
                            "room_type": "other",
                            "area_sqm": 16.23,
                            "direction": "West"
                        }
                    ]
                }
            },
            "total_deviation": 27.16
        },
        "real_time_location": {
            "source": "ip-api.com",
            "accuracy": "real_time",
            "magnetic_declination_used": 0.8,
            "location": "Panvel, India"
        },
        "true_north_accuracy": "Real-time API"
    },
    "recommendations": [
        "📍 Analysis based on location in India",
        "🌍 Specific to Maharashtra region",
        "🧭 Magnetic declination adjusted: 0.8° East",
        "🔸 Bedroom: Currently in Northeast. Ideal location: Southwest, South, West",
        "🔸 Toilet: Currently in Northeast. Ideal location: Northwest, West",
        "🔸 Kitchen: Currently in Southwest. Ideal location: Southeast",
        "✅ Keep Northeast clean, open and clutter-free for positive energy flow",
        "✅ Southwest should be heaviest - ideal for master bedroom and storage",
        "✅ Southeast must contain fire element - perfect for kitchen placement",
        "✅ Center (Brahmasthan) should remain empty for cosmic energy circulation"
    ],
    "rooms_analysis": [
        {
            "id": "a-1763626978829-za8fajy1",
            "name": "Sitout",
            "type": "other",
            "area_sqm": 5.88,
            "true_direction": "Southeast",
            "magnetic_direction": "Southeast",
            "element": "Fire",
            "placement_status": "Neutral",
            "vastu_compliance": {
                "direction_rule": "Neutral",
                "energy_flow_rule": true,
                "element_rule": true,
                "overall": "Partially Compliant"
            },
            "recommendations": []
        },
        {
            "id": "a-1763627091473-vhr8tqkp",
            "name": "Living Room",
            "type": "living_room",
            "area_sqm": 14.7,
            "true_direction": "Southeast",
            "magnetic_direction": "Southeast",
            "element": "Fire",
            "placement_status": "Neutral",
            "vastu_compliance": {
                "direction_rule": "Neutral",
                "energy_flow_rule": true,
                "element_rule": true,
                "overall": "Partially Compliant"
            },
            "recommendations": []
        },
        {
            "id": "a-1763627253156-r0lm03it",
            "name": "Bedroom",
            "type": "bedroom",
            "area_sqm": 12.45,
            "true_direction": "Northeast",
            "magnetic_direction": "Northeast",
            "element": "Water",
            "placement_status": "Avoid",
            "vastu_compliance": {
                "direction_rule": "Avoid",
                "energy_flow_rule": false,
                "element_rule": true,
                "overall": "Non-Compliant"
            },
            "recommendations": [
                "Consider moving to Southwest, South, West direction"
            ]
        },
        {
            "id": "a-1763627285219-r8huyu9u",
            "name": "Toilet",
            "type": "bathroom",
            "area_sqm": 3.64,
            "true_direction": "Northeast",
            "magnetic_direction": "Northeast",
            "element": "Water",
            "placement_status": "Avoid",
            "vastu_compliance": {
                "direction_rule": "Avoid",
                "energy_flow_rule": false,
                "element_rule": true,
                "overall": "Non-Compliant"
            },
            "recommendations": [
                "Consider moving to Northwest, West direction"
            ]
        },
        {
            "id": "a-1763627392310-k1tx4c67",
            "name": "Sitout",
            "type": "other",
            "area_sqm": 3.6,
            "true_direction": "North",
            "magnetic_direction": "North",
            "element": "Space",
            "placement_status": "Neutral",
            "vastu_compliance": {
                "direction_rule": "Neutral",
                "energy_flow_rule": true,
                "element_rule": true,
                "overall": "Partially Compliant"
            },
            "recommendations": []
        },
        {
            "id": "a-1763627451997-ztwroamh",
            "name": "Bedroom",
            "type": "bedroom",
            "area_sqm": 14.08,
            "true_direction": "Northwest",
            "magnetic_direction": "Northwest",
            "element": "Air",
            "placement_status": "Good",
            "vastu_compliance": {
                "direction_rule": "Good",
                "energy_flow_rule": true,
                "element_rule": true,
                "overall": "Compliant"
            },
            "recommendations": []
        },
        {
            "id": "a-1763627719352-d12v5l4v",
            "name": "Toilet",
            "type": "bathroom",
            "area_sqm": 3.36,
            "true_direction": "West",
            "magnetic_direction": "West",
            "element": "Space",
            "placement_status": "Ideal",
            "vastu_compliance": {
                "direction_rule": "Ideal",
                "energy_flow_rule": true,
                "element_rule": true,
                "overall": "Compliant"
            },
            "recommendations": []
        },
        {
            "id": "a-1763627755590-1qhel2qs",
            "name": "Utility",
            "type": "other",
            "area_sqm": 4.19,
            "true_direction": "West",
            "magnetic_direction": "West",
            "element": "Space",
            "placement_status": "Good",
            "vastu_compliance": {
                "direction_rule": "Good",
                "energy_flow_rule": true,
                "element_rule": true,
                "overall": "Compliant"
            },
            "recommendations": []
        },
        {
            "id": "a-1763627851002-mpp4kfmx",
            "name": "Kitchen",
            "type": "kitchen",
            "area_sqm": 8.13,
            "true_direction": "Southwest",
            "magnetic_direction": "Southwest",
            "element": "Earth",
            "placement_status": "Avoid",
            "vastu_compliance": {
                "direction_rule": "Avoid",
                "energy_flow_rule": false,
                "element_rule": true,
                "overall": "Non-Compliant"
            },
            "recommendations": [
                "Consider moving to Southeast direction"
            ]
        },
        {
            "id": "a-1763627916175-ig92l8kz",
            "name": "Pooja",
            "type": "other",
            "area_sqm": 4.2,
            "true_direction": "Southwest",
            "magnetic_direction": "Southwest",
            "element": "Earth",
            "placement_status": "Neutral",
            "vastu_compliance": {
                "direction_rule": "Neutral",
                "energy_flow_rule": true,
                "element_rule": true,
                "overall": "Partially Compliant"
            },
            "recommendations": []
        },
        {
            "id": "a-1763628025813-fyqoq10s",
            "name": "Dining Room",
            "type": "other",
            "area_sqm": 16.23,
            "true_direction": "West",
            "magnetic_direction": "West",
            "element": "Space",
            "placement_status": "Good",
            "vastu_compliance": {
                "direction_rule": "Good",
                "energy_flow_rule": true,
                "element_rule": true,
                "overall": "Compliant"
            },
            "recommendations": []
        }
    ],
    "metadata": {
        "analysis_version": "1.0",
        "generated_at": "2026-01-11T21:33:30.099764",
        "units": "meters"
    }
};
